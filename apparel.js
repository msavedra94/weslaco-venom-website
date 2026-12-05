const $ = id => document.getElementById(id);
const products = CATALOG;
let cart = [], category = 'All';

const money = n => '$' + n.toFixed(2);
const sizes = g => g === 'Youth'
  ? ['XS','S','M','L','XL']
  : ['XS','S','M','L','XL','2XL','3XL'];

for (const c of ['All','T-shirts','Crewnecks','Hoodies']) {
  let b = document.createElement('button');
  b.textContent = c;
  b.onclick = () => {
    category = c;
    render();
  };
  $('tabs').append(b);
}

function render() {
  for (const b of $('tabs').children)
    b.setAttribute('aria-pressed', String(b.textContent === category));

  $('products').replaceChildren();

  for (const p of products.filter(p => category === 'All' || p.kind === category)) {
    const el = document.createElement('article');
    el.className = 'product';

    el.innerHTML = `
      <img src="${p.image}" alt="${p.name} ${p.color} ${p.kind}">
      <h3>${p.name} · ${p.color}</h3>
      <p>${p.kind}</p>
      <p class="price">Youth ${money(p.youth)} / Adult ${money(p.adult)}</p>
      <label>Fit
        <select class="group">
          <option>Youth</option>
          <option>Adult</option>
        </select>
      </label>
      <label>Size
        <select class="size"></select>
      </label>
      <label>Quantity
        <input type="number" min="1" max="20" value="1" required>
      </label>
      <button>Add to cart</button>`;

    let g = el.querySelector('.group');
    let s = el.querySelector('.size');
    let q = el.querySelector('input');

    function fill() {
      s.replaceChildren(...sizes(g.value).map(x => new Option(x,x)));
    }

    g.onchange = fill;
    fill();

    el.querySelector('button').onclick = () => {
      if (!q.checkValidity() || !Number.isInteger(+q.value)) return;

      cart.push({
        id: p.id,
        group: g.value,
        size: s.value,
        qty: +q.value
      });

      draw();
      $('notice').textContent = 'Item added to cart.';
    };

    $('products').append(el);
  }
}

function draw() {
  document.querySelector('header a:last-child').textContent =
    'Cart (' + cart.reduce((n,i) => n+i.qty,0) + ')';

  $('lines').replaceChildren();
  let total = 0;

  cart.forEach((i,n) => {
    const p = products.find(p => p.id === i.id);
    const price = p[i.group.toLowerCase()] * i.qty;

    total += price;

    let row = document.createElement('div');
    row.className = 'line';

    row.textContent =
      `${p.name} ${p.color} ${p.kind} · ${i.group} ${i.size} × ${i.qty} · ${money(price)} `;

    let b = document.createElement('button');
    b.textContent = 'Remove';

    b.onclick = () => {
      cart.splice(n,1);
      draw();
    };

    row.append(b);
    $('lines').append(row);
  });

  $('total').textContent = 'Subtotal: ' + money(total);
  $('order').querySelector('button').disabled = !cart.length;
}

$('order').onsubmit = async e => {
  e.preventDefault();

  const b = e.target.querySelector('button');
  b.disabled = true;

  $('notice').textContent = 'Saving order…';

  try {
    const data = Object.fromEntries(new FormData(e.target));

    const r = await fetch('/.netlify/functions/apparel',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({...data,items:cart})
    });

    const d = await r.json();

    if (!r.ok) throw Error(d.error);

    $('notice').textContent =
      'Preorder received. Payment pending. Order ID: ' + d.id;

    $('payment').hidden = false;
    $('payment').replaceChildren();

    const text = document.createElement('p');

    text.textContent =
      'Send ' + money(d.total_cents/100) +
      ' and include order ID ' + d.id +
      ' in the payment note. Local pickup only in Weslaco, Texas. No shipping or delivery. This is a preorder. Please wait for pickup notification. Payments are verified manually.';

    $('payment').append(text);

    if (data.payment_method === 'cashapp') {
      const a = document.createElement('a');
      a.href = 'https://cash.app/$Martinsavedra';
      a.textContent = 'Open Cash App: $Martinsavedra';

      const im = document.createElement('img');
      im.src = 'assets/apparel/cashapp.jpeg';
      im.alt = 'Cash App payment QR';

      $('payment').append(a,document.createElement('br'),im);
    } else {
      const p = document.createElement('p');
      p.textContent = 'Scan the Zelle QR code in your banking app.';

      const im = document.createElement('img');
      im.src = 'assets/apparel/zelle.jpeg';
      im.alt = 'Zelle payment QR';

      $('payment').append(p,im);
    }

    cart = [];
    draw();
    e.target.hidden = true;
    $('payment').scrollIntoView({block:'start'});

  } catch(err) {
    $('notice').textContent = err.message;
    b.disabled = false;
  }
};

render();
draw();
