/* Fictional, device-local orders for the authenticated VoyageKeeper pilot. */
(() => {
  'use strict';
  const product = Object.freeze({title:'Walnut serving board', maker:'Laurel Run Woodworks', price:6800});
  const dollars = cents => (cents / 100).toLocaleString('en-US', {style:'currency',currency:'USD'});
  const orderLabel = row => 'VK-' + row.id.slice(0,8).toUpperCase();
  const escaped = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function openLedger(account) {
    return new Promise((resolve,reject) => {
      const req = indexedDB.open('voyagekeeper.walnut.sandbox.v1.' + account,1);
      req.onupgradeneeded = () => req.result.createObjectStore('orders',{keyPath:'id'});
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  function transaction(db,mode,perform) {
    return new Promise((resolve,reject) => {
      const tx=db.transaction('orders',mode);
      let result;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(tx.error || Error('Order could not be saved'));
      perform(tx.objectStore('orders'),value=>{result=value;});
    });
  }
  function readOrders(db) {
    return transaction(db,'readonly',(store,done)=>{
      const req=store.getAll();req.onsuccess=()=>done(req.result.sort((a,b)=>b.created-a.created));
    });
  }
  function place(db,id) {
    return transaction(db,'readwrite',(store,done)=>{
      const req=store.get(id);
      req.onsuccess=()=>{
        if(req.result){done(req.result);return;}
        const gross=product.price, processing=Math.round(gross*0.05), marketplace=Math.round(gross*0.02);
        const order={id,created:Date.now(),title:product.title,maker:product.maker,quantity:1,gross,
          processing,marketplace,net:gross-processing-marketplace,packed:false};
        store.add(order);done(order);
      };
    });
  }
  function pack(db,id) {
    return transaction(db,'readwrite',(store,done)=>{
      const req=store.get(id);
      req.onsuccess=()=>{
        const order=req.result;
        if(order){order.packed=true;store.put(order);}
        done(order);
      };
    });
  }

  function mount(host,account,valid) {
    const root=host.attachShadow({mode:'open'});
    root.innerHTML='<link rel="stylesheet" href="vk-walnut.css?v=e7966d8c133e"><div class="pilot"></div>';
    const body=root.querySelector('.pilot');
    let page='product', order=null, orders=[], draft=null, grain=false, busy=false, closed=false, connection;
    const active=()=>!closed && host.isConnected && valid();
    async function ledger(){
      if(!connection) connection=openLedger(account).catch(e=>{connection=null;throw e;});
      return connection;
    }
    const action=(key,text,kind='')=>'<button type="button" data-action="'+key+'" class="'+kind+'">'+text+'</button>';
    const image=(name,alt)=>'<img class="photo" src="vk-walnut-'+name+'.webp" alt="'+alt+'">';
    const kicker=text=>'<p class="kicker">'+text+'</p>';
    const boardImage=(detail=false)=>image(detail?'grain':'board',detail?'Rounded edge and end grain of the walnut board':'Oiled walnut serving board with a hanging hole');
    const header=(section,title)=>kicker(section)+'<h2 tabindex="-1">'+title+'</h2>';
    const shop=()=>'<div class="split"><figure>'+boardImage(grain)+action('photo',grain?'View full board':'View grain detail','on-photo')+'</figure><section>'+
      header('Laurel Run Woodworks','Walnut serving board')+'<p class="price">$68.00</p><p class="location">Staunton, Virginia</p><p>Solid walnut with hand-rounded edges and an oil finish.</p><div class="actions">'+
      action('add',draft?'View bag →':'Add to bag','primary')+action('maker','Meet the maker →','text')+'</div></section></div>';
    const maker=()=>'<div class="split"><figure>'+image('maker','Mara holding the walnut board in her workshop')+'</figure><section>'+
      header('Staunton, Virginia','Mara at Laurel Run')+'<p>Mara shapes each board by hand and rubs oil into the walnut to bring out the grain.</p>'+
      '<p class="muted">Fictional maker for this pilot.</p>'+action('product','Back to the board →','primary')+'</section></div>';
    const line=(label,value)=>'<div class="line"><span>'+label+'</span><strong>'+value+'</strong></div>';
    function checkout(received) {
      return '<div class="split"><figure>'+boardImage()+'</figure><section>'+header('Sandbox checkout',received?'Order received':'Your bag')+
        (received?'<p class="code">'+escaped(orderLabel(order))+'</p>':'')+'<h3>'+product.title+'</h3><p>'+product.maker+'</p>'+
        line('Quantity','1')+line('Sandbox total',dollars(received?order.gross:product.price))+
        '<p class="muted">'+(received?'Saved in this browser. No payment was taken.':'Test purchase only. No card or shipping address needed.')+'</p><div class="actions">'+
        (received?action('review','See the maker’s order →','primary'):action('buy','Place sandbox order · $68.00','primary'))+
        (received?'':action('product','Back to board','text'))+'</div></section></div>';
    }
    function desk(){
      const list = orders.map(row => `
        <button type="button" class="order" data-action="open" data-id="${escaped(row.id)}">
          <span class="order-item">
            <strong>${escaped(row.title)}</strong>
            <small>${escaped(orderLabel(row))} · ${row.packed ? 'Packed' : 'To pack'}</small>
          </span>
          <span class="order-amount"><small>Sale</small><strong>${dollars(row.gross)}</strong></span>
          <span class="order-amount order-payout"><small>Your payout</small><strong>${dollars(row.net)}</strong></span>
          <span class="order-arrow" aria-hidden="true">→</span>
        </button>`).join('');
      return '<section class="wide">'+header(product.maker,'Maker desk')+'<p>Sandbox orders saved on this iPad or browser.</p>'+
        (list||'<div class="empty"><h3>Your first order starts at the board.</h3>'+action('product','Shop the board →','primary')+'</div>')+'</section>';
    }
    function review() {
      return '<section class="wide">'+header(product.maker,'Maker’s order')+'<p class="code">'+escaped(orderLabel(order))+' · '+(order.packed?'Packed':'To pack')+'</p>'+
        '<div class="columns"><article><div class="item">'+boardImage()+'<div><h3>'+escaped(order.title)+'</h3><p>Quantity '+order.quantity+'</p></div></div>'+
        (order.packed?'<p class="chip">✓ Marked as packed</p>':action('pack','Mark as packed','primary'))+'</article>'+
        '<article class="statement">'+kicker('Sandbox payout')+'<div class="net">'+dollars(order.net)+'</div>'+
        line('Board sale',dollars(order.gross))+line('Processing · 5%','−'+dollars(order.processing))+line('Marketplace · 2%','−'+dollars(order.marketplace))+
        '<p class="muted">Example fees. No funds transfer.</p></article></div>'+action('desk','← All sandbox orders','text')+'</section>';
    }
    function render(next){
      if(!active())return;
      page=next;
      const owner=next==='review'||next==='desk';
      let content;
      switch(next){
        case 'product':content=shop();break;
        case 'maker':content=maker();break;
        case 'bag':content=checkout(false);break;
        case 'receipt':content=checkout(true);break;
        case 'desk':content=desk();break;
        case 'review':content=review();break;
      }
      body.innerHTML='<nav aria-label="VoyageKeeper pilot"><span class="badge">Sandbox</span><div>'+
        action('product','Shop',owner?'nav':'selected nav')+action('desk','Maker desk',owner?'selected nav':'nav')+'</div></nav><main>'+content+'</main><p role="status" class="status" hidden></p>';
      body.querySelector('h2')?.focus({preventScroll:true});
    }
    async function handle(button) {
      if(!active()||busy)return;
      busy=true;
      button.disabled=true;
      const key=button.dataset.action;
      try{
        if(key==='photo'){grain=!grain;render('product');}
        if(key==='maker'||key==='product')render(key);
        if(key==='add'){draft ||= crypto.randomUUID();render('bag');}
        if(key==='buy' && draft){
          const db=await ledger();if(!active())return;
          const saved=await place(db,draft);if(!active())return;
          order=saved;draft=null;render('receipt');
        }
        if(key==='review'&&order)render('review');
        if(key==='desk'){
          orders=await readOrders(await ledger());if(active())render('desk');
        }
        if(key==='open'){
          order=orders.find(row=>row.id===button.dataset.id);
          if(order)render('review');
        }
        if(key==='pack'&&order){
          const db=await ledger();if(!active())return;
          const updated=await pack(db,order.id);
          if(!updated)throw Error();
          order=updated;render('review');
        }
      }catch{
        if(active()){const status=body.querySelector('.status');status.hidden=false;status.textContent='The iPad could not open or save this sandbox order. Allow site storage in Safari and try again.';}
      }finally{busy=false;button.disabled=false;}
    }
    body.addEventListener('click',e=>{const button=e.target.closest('button[data-action]');if(button)void handle(button);});
    render('product');
    return ()=>{closed=true;if(connection)void connection.then(db=>db.close(),()=>{});};
  }
  window.VoyageKeeperWalnut=Object.freeze({mount});
})();
