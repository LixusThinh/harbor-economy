import{M as B}from"./mapRenderer-C0eKa_Kl.js";const K=[1,5,10,30];class F{constructor(o,t=42){if(this.seed=t,this.session=o(t),this.start=this.frame=this.previous=this.session.snapshot(),!this.frame.ship?.atHome)throw new Error("Chưa có tàu ở cảng nhà.");this.note("Sẵn sàng tại cảng nhà")}session;start;frame;previous;phase="home";speed=10;paused=!0;fraction=0;sold=0;salesMg=0;log=[];get item(){return this.session.commodity}get stock(){return this.frame.inventory?.[this.item]??0}get cargo(){return this.frame.ship?.cargo[this.item]??0}get limit(){const o=this.frame.ship;return Math.max(0,Math.min(this.stock,(o.capacity??0)-o.cargoTotal))}get sailing(){return this.phase==="outbound"||this.phase==="returning"}note(o,t=this.frame.tick){this.log.unshift("T"+t+" · "+o),this.log.length=Math.min(60,this.log.length)}step(o){const t=this.frame,i=this.session.advance(1,o);this.previous=t,this.frame=i;for(const n of i.events)n.tick>t.tick&&n.tick<=i.tick&&this.note(n.text,n.tick);this.sailing&&(this.phase==="outbound"?i.ship?.atOris:i.ship?.atHome)&&(this.phase=this.phase==="outbound"?"oris":"finished",this.paused=!0,this.fraction=0,this.note(this.phase==="oris"?"Đã cập cảng Oris":"Đã trở về cảng nhà"))}trade(o,t){const i=o==="LOAD_SHIP",n=o==="SELL_AT_ORIS";if(this.phase!==(n?"oris":"home"))throw new Error("Tàu chưa ở đúng cảng.");if(!Number.isSafeInteger(t)||t<1||t>(i?this.limit:this.cargo))throw new Error("Kiểm tra số lượng, hàng trong kho và sức chứa tàu.");const a=this.frame,g=this.cargo;this.step({type:o,item:this.item,qty:t});const m=Math.abs(this.cargo-g);if(!m)throw new Error("Giao dịch chưa thực hiện được. Xem nhật ký.");if(n){this.sold+=m;const v=c=>c.playerGoldMg==null||c.playerFaucetTotalMg==null||c.playerSinkTotalMg==null?null:c.playerGoldMg-c.playerFaucetTotalMg+c.playerSinkTotalMg,k=v(a),h=v(this.frame);this.salesMg=k==null||h==null||this.salesMg==null?null:this.salesMg+h-k}this.note((i?"Đã chất ":n?"Đã bán ":"Đã dỡ ")+m)}depart(){const o=this.phase==="home";if(!o&&this.phase!=="oris")throw new Error("Tàu chưa sẵn sàng.");if(o&&!this.cargo)throw new Error("Hãy chất hàng trước khi đi.");if(this.step({type:o?"SEND_SHIP_TO_ORIS":"SEND_SHIP_HOME"}),!(this.frame.ship?.ticksToArrival??0))throw new Error("Tàu chưa rời bến.");this.phase=o?"outbound":"returning",this.note(o?"Xuất bến đi Oris":"Rời Oris về nhà"),this.fraction=0,this.paused=!1}update(o){if(!(!this.sailing||this.paused)){this.fraction+=o*this.speed;for(let t=0;t<12&&this.fraction>=1&&(this.step(),!this.paused);t++)this.fraction-=1}}}const U={home:"Cảng nhà",outbound:"Đi Oris",oris:"Cảng Oris",returning:"Về nhà",finished:"Đã cập bến"},X=new Intl.NumberFormat("vi-VN",{maximumFractionDigits:3}),r=l=>l==null?"—":X.format(l);function Y(l,o){let t=new F(o);l.innerHTML=`
    <header><div class="brand">
      <svg width="44" height="44" viewBox="0 0 44 44" aria-hidden="true">
        <circle cx="22" cy="22" r="22" fill="#fda77d"/>
        <path fill="#102944" d="M21 6v18H9zm3 4 10 14H24zM6 26h32l-6 7H12z"/>
        <path stroke="#102944" d="M12 36q5 -2 10 0t10 0" fill="none" stroke-width="2"/>
      </svg>Harbor Economy</div>
      <div class="metrics"><span>Vàng<b id="gold"></b></span><span>Dân số<b id="pop"></b></span>
      <span>Kho nhà<b id="stock"></b></span></div>
      <button id="reset">↺ Chơi lại</button>
    </header>
    <main>
      <section class="map" aria-label="Bản đồ và thời gian">
        <canvas aria-label="Tuyến hàng hải từ cảng nhà đến Oris"></canvas>
        <div class="controls"><button id="pause"></button>
        <div id="speeds" role="group" aria-label="Tốc độ mô phỏng"></div>
        <span id="clock"></span></div>
      </section>
      <aside>
        <small>CHUYẾN TÀU ĐẦU TIÊN</small>
        <h1 id="phase" aria-live="polite"></h1>
        <p id="guide"></p>
        <div class="manifest">
          <div class="line"><b id="item"></b><strong id="cargo"></strong></div>
          <progress id="space" aria-label="Sức chứa đã dùng"></progress>
          <div class="line"><span>Giá tham khảo tại Oris</span><b id="price"></b></div>
        </div>
        <p id="receipt"></p><div id="orders">
          <div class="line"><label for="qty">Số lượng</label><input type="number" id="qty" min="1" step="1" required></div>
          <input type="range" id="range" min="1" aria-label="Chọn số lượng">
          <div class="line"><button id="load">Chất hàng</button><button id="unload">Dỡ hàng</button></div>
          <button id="sell" class="primary">Bán tại Oris</button>
        </div>
        <div id="travel"><div class="line">Còn lại <b id="eta"></b></div>
          <progress id="distance" aria-label="Tiến độ chuyến đi"></progress></div>
        <div id="report"></div>
        <p id="error" role="alert"></p>
        <button id="go" class="primary"></button>
      </aside>
      <section class="journal"><div class="line"><h2>Nhật ký chuyến đi</h2><a href="?mode=replay">Mở bản ghi khác ↗</a></div>
        <ol id="log"></ol></section>
    </main>
    <dialog><h2>Chơi lại từ đầu?</h2><p>Chuyến hiện tại sẽ kết thúc. Cảng và hàng hóa sẽ trở về trạng thái ban đầu.</p>
    <form method="dialog" class="line"><button value="cancel">Tiếp tục</button><button value="reset" class="primary">Chơi lại</button></form></dialog>`;const i=e=>l.querySelector("#"+e),n=e=>i(e),a=i("qty"),g=i("range"),m=l.querySelector("canvas"),v=new B(m),k=matchMedia("(prefers-reduced-motion: reduce)"),h=l.querySelector("dialog");let c=[],H="",T,y=performance.now(),E="",L=-1;function S(){const e=t.frame;c.at(-1)?.tick!==e.tick&&c.push({tick:e.tick,pop:e.cityPopulation});const s=t.sailing&&!k.matches;v.render({frame:s?t.previous:e,nextFrame:e,alpha:s?Math.min(1,t.fraction):0,meta:t.session.meta,populationSeries:c})}function O(){const e=a.valueAsNumber,s=Number.isSafeInteger(e)&&e>0;n("load").disabled=!s||e>t.limit,n("unload").disabled=n("sell").disabled=!s||e>t.cargo,n("go").disabled=t.phase==="home"&&!t.cargo,n("pause").disabled=!t.sailing,n("pause").textContent=t.sailing?t.paused?"▶ Tiếp tục":"Ⅱ Tạm dừng":"Đang neo";for(const f of Array.from(i("speeds").querySelectorAll("button")))f.setAttribute("aria-pressed",String(Number(f.value)===t.speed))}function N(){const{frame:e,phase:s,session:f,start:C,item:w}=t,x=s==="home",b=s==="oris",A=s==="finished",M=e.ship,R=f.meta.goldScale,p=u=>u==null?"—":r(u/R),z=e.oris.displayMg?.[w],P=f.meta.items.find(u=>u.id===w)?.name??w;i("item").textContent=P+" trên tàu",i("stock").textContent=r(t.stock)+" "+P.toLowerCase(),i("gold").textContent=p(e.playerGoldMg),i("pop").textContent=r(e.cityPopulation),i("clock").textContent="Tick "+r(e.tick),i("phase").textContent=U[s],i("cargo").textContent=r(t.cargo)+" / "+r(M.capacity);const q=i("space");q.max=M.capacity||1,q.value=M.cargoTotal,i("price").textContent=p(z)+" vàng",i("receipt").textContent=b&&t.sold?"Đã bán "+t.sold+" · Thu "+p(t.salesMg)+" vàng":"",i("orders").hidden=!(x||b&&t.cargo>0),n("load").hidden=n("unload").hidden=!x,n("sell").hidden=!b,n("go").hidden=t.sailing,n("go").textContent=x?"Xuất bến →":A?"Thử lại cùng điều kiện":"Trở về cảng nhà",n("go").classList.toggle("primary",!b||!t.cargo),i("travel").hidden=!t.sailing;const I=i("distance");I.max=f.meta.portDistanceTicks,I.value=I.max-(M.ticksToArrival??0),i("eta").textContent=r(M.ticksToArrival)+" tick";const G=x?Math.max(t.limit,t.cargo):t.cargo;if(a.max=g.max=String(Math.max(G,1)),(s!==T||a.valueAsNumber>G)&&(a.value=String(Math.max(1,b?t.cargo:Math.ceil(t.limit/2))),g.value=a.value),i("guide").textContent=x?t.cargo?"Có thể chất thêm "+t.limit+" hoặc dỡ tối đa "+t.cargo+". Xuất bến khi đã sẵn sàng.":"Chọn lượng hàng mang đi rồi nhấn Chất hàng. Hãy để lại đủ hàng cho dân ở nhà.":b?t.cargo?"Giá thực nhận phụ thuộc lượng bán. Hàng chưa bán sẽ theo tàu về nhà.":"Hàng đã bán hết. Đưa tàu về để xem kết quả.":A?"So sánh lúc bắt đầu và lúc về. Vàng thay đổi cả do hoạt động trong thành phố.":"Chọn tốc độ dưới bản đồ. Tàu tự dừng khi cập cảng.",i("report").hidden=!A,A&&T!=="finished"){const u="Chở đi "+(t.sold+t.cargo)+" · Bán "+t.sold+" · Vàng "+p(e.playerGoldMg)+" · Dân "+r(e.cityPopulation)+" · Kho "+r(t.stock)+" · "+(e.tick-C.tick)+" tick";i("report").innerText="Vàng: "+p(C.playerGoldMg)+" → "+p(e.playerGoldMg)+`
Dân số: `+r(C.cityPopulation)+" → "+r(e.cityPopulation)+`
Kho nhà: `+r(C.inventory?.[w])+" → "+r(t.stock)+`
Chở đi: `+(t.sold+t.cargo)+" · Đã bán: "+t.sold+`
Thu từ bán hàng: `+p(t.salesMg)+` vàng
Hàng mang về: `+t.cargo+" · Thời gian: "+(e.tick-C.tick)+" tick"+(E?`

Chuyến trước
`+E:""),E=u}t.log[0]!==H&&(i("log").replaceChildren(...t.log.map(u=>{const V=document.createElement("li");return V.textContent=u,V})),H=t.log[0]),T=s,L=e.tick,O()}function d(e){i("error").textContent="";try{e()}catch(s){t.paused=!0,i("error").textContent=s instanceof Error?s.message:String(s)}y=performance.now(),N(),S()}function _(){d(()=>{t=new F(o,t.seed),T=void 0,H="",c=[]})}a.oninput=()=>{g.value=a.value,O()},g.oninput=()=>{a.value=g.value,O()},n("load").onclick=()=>d(()=>t.trade("LOAD_SHIP",a.valueAsNumber)),n("unload").onclick=()=>d(()=>t.trade("UNLOAD_SHIP",a.valueAsNumber)),n("sell").onclick=()=>d(()=>t.trade("SELL_AT_ORIS",a.valueAsNumber)),n("go").onclick=()=>{t.phase==="finished"?_():d(()=>t.depart()),t.sailing&&n("pause").focus({preventScroll:!0})},n("pause").onclick=()=>d(()=>{t.paused=!t.paused}),n("reset").onclick=()=>h.showModal(),h.onclose=()=>{y=performance.now(),h.returnValue==="reset"&&_(),h.returnValue=""};for(const e of K){const s=document.createElement("button");s.value=String(e),s.textContent=e+"×",s.onclick=()=>d(()=>{t.speed=e}),i("speeds").append(s)}new ResizeObserver(()=>{v.resize(),S()}).observe(m),document.addEventListener("visibilitychange",()=>{y=performance.now()});function D(e){if(!document.hidden&&!h.open&&!t.paused)try{t.update(Math.max(0,e-y)/1e3);const s=L!==t.frame.tick;s&&(N(),!t.sailing&&document.activeElement===document.body&&(t.phase==="oris"&&t.cargo?a:n("go")).focus({preventScroll:!0})),(!k.matches||t.paused||s)&&S()}catch(s){d(()=>{throw s})}y=e,requestAnimationFrame(D)}v.resize(),N(),S(),requestAnimationFrame(D)}export{Y as mount};
