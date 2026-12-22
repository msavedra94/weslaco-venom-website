const $=id=>document.getElementById(id);
const categories=['All','T-shirts','Crewnecks','Hoodies'];
let category=categories.includes(new URLSearchParams(location.search).get('category'))?new URLSearchParams(location.search).get('category'):'All';
const label=c=>c==='Crewnecks'?'Sweaters':c==='T-shirts'?'Shirts':c;
for(const c of categories){const b=document.createElement('button');b.type='button';b.textContent=label(c);b.dataset.kind=c;b.onclick=()=>selectCategory(c,false);$('tabs').append(b);}
function selectCategory(c,scroll){category=c;const u=new URL(location.href);if(c==='All')u.searchParams.delete('category');else u.searchParams.set('category',c);history.replaceState(null,'',u);render();if(scroll)$('collection').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
function render(){
 document.querySelectorAll('.category-tile').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.kind===category)));
 $('collection').textContent=category==='All'?'APPAREL COLLECTION':'VENOM '+label(category).toUpperCase();
 for(const b of $('tabs').children)b.setAttribute('aria-pressed',String(b.dataset.kind===category));
 $('products').replaceChildren();
 for(const p of products.filter(p=>category==='All'||p.kind===category)){
  const el=document.createElement('article');el.className='product';
  const im=document.createElement('img');im.src=p.image;im.alt=p.name+' '+p.color+' '+p.kind;im.loading='lazy';
  const h=document.createElement('h3');h.textContent=p.name;
  const detail=document.createElement('p');detail.textContent=p.color+' · '+label(p.kind);
  el.append(im,h,detail);$('products').append(el);
 }
}
document.querySelectorAll('.category-tile').forEach(b=>b.onclick=()=>selectCategory(b.dataset.kind,true));
render();if(category!=='All')requestAnimationFrame(()=>$('collection').scrollIntoView({block:'start'}));
