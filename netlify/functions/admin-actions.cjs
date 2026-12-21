
const { db, reply } = require('./_shared.cjs');
const { email, rows } = require('./_communications.cjs');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY;

async function verifyAdmin(event) {
  const authorization =
    event.headers?.authorization ||
    event.headers?.Authorization ||
    '';

  if (!authorization.startsWith('Bearer ')) {
    return { error: 'Login required', code: 401 };
  }

  const token = authorization.slice(7).trim();

  if (!token || !SUPABASE_URL || !SUPABASE_KEY) {
    return { error: 'Unauthorized', code: 401 };
  }

  const response = await fetch(
    `${SUPABASE_URL}/auth/v1/user`,
    {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: `Bearer ${token}`
      }
    }
  );

  if (!response.ok) {
    return { error: 'Session expired', code: 401 };
  }

  const user = await response.json();

  if (!user.id) {
    return { error: 'Unauthorized', code: 401 };
  }

  const admins = await db('venom_admins', {
    query:
      '?select=user_id&user_id=eq.' +
      encodeURIComponent(user.id) +
      '&limit=1'
  });

  if (!admins || admins.length !== 1) {
    return {
      error: 'Administrator access required',
      code: 403
    };
  }

  return { user };
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return reply(405, { error: 'Method not allowed' });
  }

  try {
    const auth = await verifyAdmin(event);

    if (auth.error) {
      return reply(auth.code, { error: auth.error });
    }

    let data;

    try {
      data = JSON.parse(event.body || '{}');
    } catch {
      return reply(400, { error: 'Invalid request' });
    }

    const id = data.id;
    const action = data.action;

    if (
      typeof id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    ) {
      return reply(400, {
        error: 'Invalid registration ID'
      });
    }

    if (action === 'edit_email') {
      const address = typeof data.guardian_email === 'string' ? email(data.guardian_email) : '';
      if (!address || address.split('@')[0].startsWith('.') || address.split('@')[0].endsWith('.') || address.split('@')[0].includes('..')) {
        return reply(400, { error: 'Enter a valid email address.' });
      }
      if (data.confirm !== 'EDIT EMAIL' || (data.expected_email !== null && typeof data.expected_email !== 'string')) {
        return reply(400, { error: 'Confirm the email change before saving.' });
      }
      const contacts = await rows();
      const selected = contacts.find(r => r.id === id);
      if (!selected || !['paid','reserved'].includes(selected.status)) {
        return reply(409, { error: 'Only active registrations can be edited.' });
      }
      const previous = selected.guardian_email ?? null;
      if (previous !== data.expected_email) {
        return reply(409, { error: 'The email has changed. Refresh the list and try again.' });
      }
      // Correcting an address must not bypass a recorded opt-out on this or a sibling registration.
      const oldNormalized = String(previous || '').trim().toLowerCase();
      const optedOut = selected.reminders_disabled === true || contacts.some(r =>
        r.reminders_disabled === true && [oldNormalized,address].includes(String(r.guardian_email || '').trim().toLowerCase()) &&
        !!String(r.guardian_email || '').trim()
      );
      const body = { guardian_email: address };
      if (optedOut) body.reminders_disabled = true;
      const emailFilter = previous === null ? 'is.null' : 'in.(' + encodeURIComponent(JSON.stringify(previous)) + ')';
      const preferenceFilter = selected.reminders_disabled == null ? 'is.null' : 'eq.' + selected.reminders_disabled;
      const updated = await db('venom_reservations', {
        method: 'PATCH',
        query: '?id=eq.' + encodeURIComponent(id) +
          '&status=in.(paid,reserved)&guardian_email=' + emailFilter +
          '&reminders_disabled=' + preferenceFilter + '&select=id,status,guardian_email,reminders_disabled',
        prefer: 'return=representation',
        body
      });
      if (!Array.isArray(updated) || updated.length !== 1) {
        return reply(409, { error: 'Registration or email preference changed. Refresh and try again.' });
      }
      return reply(200, {
        success: true,
        message: optedOut ? 'Email updated. Existing email opt-out preserved.' : 'Email address updated.',
        registration: updated[0]
      });
    }

    if (action === 'mark_paid') {
      const method = data.payment_method;

      if (!['zelle', 'cash'].includes(method)) {
        return reply(400, {
          error: 'Select Zelle or cash'
        });
      }

      const updated = await db('venom_reservations', {
        method: 'PATCH',
        query:
          '?id=eq.' + encodeURIComponent(id) +
          '&status=eq.reserved' +
          '&select=id,status,paid_at,payment_method',
        prefer: 'return=representation',
        body: {
          status: 'paid',
          paid_at: new Date().toISOString(),
          expires_at: null,
          payment_method: method,
          payment_confirmed_by: auth.user.id,
          payment_notes: 'Uniform fee confirmed by admin'
        }
      });

      if (!updated || updated.length !== 1) {
        return reply(409, {
          error: 'Registration is no longer pending'
        });
      }

      return reply(200, {
        success: true,
        message: 'Uniform payment confirmed',
        registration: updated[0]
      });
    }

    if (action === 'cancel') {
      const updated = await db('venom_reservations', {
        method: 'PATCH',
        query:
          '?id=eq.' + encodeURIComponent(id) +
          '&status=eq.reserved' +
          '&select=id,status',
        prefer: 'return=representation',
        body: {
          status: 'cancelled'
        }
      });

      if (!updated || updated.length !== 1) {
        return reply(409, {
          error: 'Only pending registrations can be cancelled'
        });
      }

      return reply(200, {
        success: true,
        message: 'Registration cancelled and spot released',
        registration: updated[0]
      });
    }

    return reply(400, {
      error: 'Unknown administrator action'
    });

  } catch (error) {
    console.error('Admin action failed');

    return reply(503, {
      error: 'Unable to update registration'
    });
  }
};

