import{M as j}from"./mapRenderer-C0eKa_Kl.js";const Y=[1,5,10,30];class K{constructor(s,t=42){if(this.seed=t,this.session=s(t),this.start=this.frame=this.previous=this.session.snapshot(),!this.frame.ship?.atHome)throw new Error("Chưa có tàu ở cảng nhà.");this.note("Sẵn sàng tại cảng nhà")}session;start;frame;previous;phase="home";speed=10;paused=!0;fraction=0;sold=0;salesMg=0;log=[];get settlement(){const s=this.start.playerGoldMg,t=this.frame.playerGoldMg,e=s==null||t==null?null:t-s,i=this.salesMg,o=e==null||i==null?null:e-i;return{salesMg:i,townMg:o,netMg:e}}get item(){return this.session.commodity}get stock(){return this.frame.inventory?.[this.item]??0}get cargo(){return this.frame.ship?.cargo[this.item]??0}get limit(){const s=this.frame.ship;return Math.max(0,Math.min(this.stock,(s.capacity??0)-s.cargoTotal))}get sailing(){return this.phase==="outbound"||this.phase==="returning"}note(s,t=this.frame.tick){this.log.unshift("T"+t+" · "+s),this.log.length=Math.min(60,this.log.length)}step(s){const t=this.frame,e=this.session.advance(1,s);this.previous=t,this.frame=e,this.sailing&&(this.phase==="outbound"?e.ship?.atOris:e.ship?.atHome)&&(this.phase=this.phase==="outbound"?"oris":"finished",this.paused=!0,this.fraction=0,this.note(this.phase==="oris"?"Đã cập cảng Oris":"Đã trở về cảng nhà"))}trade(s,t){const e=s==="LOAD_SHIP",i=s==="SELL_AT_ORIS";if(this.phase!==(i?"oris":"home"))throw new Error("Tàu chưa ở đúng cảng.");if(!Number.isSafeInteger(t)||t<1||t>(e?this.limit:this.cargo))throw new Error("Kiểm tra số lượng, hàng trong kho và sức chứa tàu.");const o=this.frame,g=this.cargo;this.step({type:s,item:this.item,qty:t});const m=Math.abs(this.cargo-g);if(!m)throw new Error("Giao dịch chưa thực hiện được. Hãy kiểm tra hàng trên tàu và trong kho.");if(i){this.sold+=m;const v=l=>l.playerGoldMg==null||l.playerFaucetTotalMg==null||l.playerSinkTotalMg==null?null:l.playerGoldMg-l.playerFaucetTotalMg+l.playerSinkTotalMg,k=v(o),d=v(this.frame);this.salesMg=k==null||d==null||this.salesMg==null?null:this.salesMg+d-k}this.note((e?"Đã chất ":i?"Đã bán ":"Đã dỡ ")+m)}depart(){const s=this.phase==="home";if(!s&&this.phase!=="oris")throw new Error("Tàu chưa sẵn sàng.");if(s&&!this.cargo)throw new Error("Hãy chất hàng trước khi đi.");if(this.step({type:s?"SEND_SHIP_TO_ORIS":"SEND_SHIP_HOME"}),!(this.frame.ship?.ticksToArrival??0))throw new Error("Tàu chưa rời bến.");this.phase=s?"outbound":"returning",this.note(s?"Xuất bến đi Oris":"Rời Oris về nhà"),this.fraction=0,this.paused=!1}update(s){if(!(!this.sailing||this.paused)){this.fraction+=s*this.speed;for(let t=0;t<12&&this.fraction>=1&&(this.step(),!this.paused);t++)this.fraction-=1}}}const J={home:"Cảng nhà",outbound:"Đi Oris",oris:"Cảng Oris",returning:"Về nhà",finished:"Đã cập bến"},Q=new Intl.NumberFormat("vi-VN",{maximumFractionDigits:3}),r=h=>h==null?"—":Q.format(h);function Z(h,s){let t=new K(s);h.innerHTML=`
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
        <div id="report">
          <dl class="ledger" aria-label="Thay đổi ngân khố">
            <div><dt>Thu từ bán hàng</dt><dd id="sales"></dd></div>
            <div><dt>Thu chi ròng tại cảng nhà</dt><dd id="town"></dd></div>
            <div><dt>Thay đổi ngân khố</dt><dd id="net"></dd></div>
          </dl>
          <div id="totals"></div>
        </div>
        <p id="error" role="alert"></p>
        <button id="go" class="primary"></button>
      </aside>
      <section class="journal"><div class="line"><h2>Nhật ký chuyến đi</h2><a href="?mode=replay">Mở bản ghi khác ↗</a></div>
        <ol id="log"></ol></section>
    </main>
    <dialog><h2>Chơi lại từ đầu?</h2><p>Chuyến hiện tại sẽ kết thúc. Cảng và hàng hóa sẽ trở về trạng thái ban đầu.</p>
    <form method="dialog" class="line"><button value="cancel">Tiếp tục</button><button value="reset" class="primary">Chơi lại</button></form></dialog>`;const e=n=>h.querySelector("#"+n),i=n=>e(n),o=e("qty"),g=e("range"),m=h.querySelector("canvas"),v=new j(m),k=matchMedia("(prefers-reduced-motion: reduce)"),d=h.querySelector("dialog");let l=[],N="",x,y=performance.now(),G="",q=-1;function w(){const n=t.frame;l.at(-1)?.tick!==n.tick&&l.push({tick:n.tick,pop:n.cityPopulation});const a=t.sailing&&!k.matches;v.render({frame:a?t.previous:n,nextFrame:n,alpha:a?Math.min(1,t.fraction):0,meta:t.session.meta,populationSeries:l})}function I(){const n=o.valueAsNumber,a=Number.isSafeInteger(n)&&n>0;i("load").disabled=!a||n>t.limit,i("unload").disabled=i("sell").disabled=!a||n>t.cargo,i("go").disabled=t.phase==="home"&&!t.cargo,i("pause").disabled=!t.sailing,i("pause").textContent=t.sailing?t.paused?"▶ Tiếp tục":"Ⅱ Tạm dừng":"Đang neo";for(const b of Array.from(e("speeds").querySelectorAll("button")))b.setAttribute("aria-pressed",String(Number(b.value)===t.speed))}function L(){const{frame:n,phase:a,session:b,start:M,item:S}=t,C=a==="home",f=a==="oris",H=a==="finished",T=n.ship,U=b.meta.goldScale,p=c=>c==null?"—":r(c/U),X=n.oris.displayMg?.[S],R=b.meta.items.find(c=>c.id===S)?.name??S;e("item").textContent=R+" trên tàu",e("stock").textContent=r(t.stock)+" "+R.toLowerCase(),e("gold").textContent=p(n.playerGoldMg),e("pop").textContent=r(n.cityPopulation),e("clock").textContent="Tick "+r(n.tick),e("phase").textContent=J[a],e("cargo").textContent=r(t.cargo)+" / "+r(T.capacity);const z=e("space");z.max=T.capacity||1,z.value=T.cargoTotal,e("price").textContent=p(X)+" vàng",e("receipt").textContent=f&&t.sold?"Đã bán "+t.sold+" · Thu "+p(t.salesMg)+" vàng":"",e("orders").hidden=!(C||f&&t.cargo>0),i("load").hidden=i("unload").hidden=!C,i("sell").hidden=!f,i("go").hidden=t.sailing,i("go").textContent=C?"Xuất bến →":H?"Thử lại cùng điều kiện":"Trở về cảng nhà",i("go").classList.toggle("primary",!f||!t.cargo),e("travel").hidden=!t.sailing;const _=e("distance");_.max=b.meta.portDistanceTicks,_.value=_.max-(T.ticksToArrival??0),e("eta").textContent=r(T.ticksToArrival)+" tick";const B=C?Math.max(t.limit,t.cargo):t.cargo;if(o.max=g.max=String(Math.max(B,1)),(a!==x||o.valueAsNumber>B)&&(o.value=String(Math.max(1,f?t.cargo:Math.ceil(t.limit/2))),g.value=o.value),e("guide").textContent=C?t.cargo?"Có thể chất thêm "+t.limit+" hoặc dỡ tối đa "+t.cargo+". Xuất bến khi đã sẵn sàng.":"Chọn lượng hàng mang đi rồi nhấn Chất hàng. Hãy để lại đủ hàng cho dân ở nhà.":f?t.cargo?"Giá thực nhận phụ thuộc lượng bán. Hàng chưa bán sẽ theo tàu về nhà.":"Hàng đã bán hết. Đưa tàu về để xem kết quả.":H?"Tiền bán hàng cộng với thu chi tại cảng nhà là mức thay đổi ngân khố.":"Chọn tốc độ dưới bản đồ. Tàu tự dừng khi cập cảng.",e("report").hidden=!H,H&&x!=="finished"){const c="Chở đi "+(t.sold+t.cargo)+" · Bán "+t.sold+" · Vàng "+p(n.playerGoldMg)+" · Dân "+r(n.cityPopulation)+" · Kho "+r(t.stock)+" · "+(n.tick-M.tick)+" tick",{salesMg:A,townMg:E,netMg:O}=t.settlement,D=P=>P==null?"—":(P>0?"+":"")+p(P)+" vàng";e("sales").textContent=D(A),e("town").textContent=D(E),e("net").textContent=D(O),e("totals").innerText="Vàng: "+p(M.playerGoldMg)+" → "+p(n.playerGoldMg)+`
Dân số: `+r(M.cityPopulation)+" → "+r(n.cityPopulation)+`
Kho nhà: `+r(M.inventory?.[S])+" → "+r(t.stock)+`
Chở đi: `+(t.sold+t.cargo)+" · Đã bán: "+t.sold+`
Hàng mang về: `+t.cargo+" · Thời gian: "+(n.tick-M.tick)+" tick"+(G?`

Chuyến trước
`+G:""),G=c}t.log[0]!==N&&(e("log").replaceChildren(...t.log.map(c=>{const A=document.createElement("li"),E=c.indexOf(" · "),O=document.createElement("span");return O.textContent=c.slice(0,E),A.append(O,c.slice(E+3)),A})),N=t.log[0]),x=a,q=n.tick,I()}function u(n){e("error").textContent="";try{n()}catch(a){t.paused=!0,e("error").textContent=a instanceof Error?a.message:String(a)}y=performance.now(),L(),w()}function V(){u(()=>{t=new K(s,t.seed),x=void 0,N="",l=[]})}o.oninput=()=>{g.value=o.value,I()},g.oninput=()=>{o.value=g.value,I()},i("load").onclick=()=>u(()=>t.trade("LOAD_SHIP",o.valueAsNumber)),i("unload").onclick=()=>u(()=>t.trade("UNLOAD_SHIP",o.valueAsNumber)),i("sell").onclick=()=>u(()=>t.trade("SELL_AT_ORIS",o.valueAsNumber)),i("go").onclick=()=>{t.phase==="finished"?V():u(()=>t.depart()),t.sailing&&i("pause").focus({preventScroll:!0})},i("pause").onclick=()=>u(()=>{t.paused=!t.paused}),i("reset").onclick=()=>d.showModal(),d.onclose=()=>{y=performance.now(),d.returnValue==="reset"&&V(),d.returnValue=""};for(const n of Y){const a=document.createElement("button");a.value=String(n),a.textContent=n+"×",a.onclick=()=>u(()=>{t.speed=n}),e("speeds").append(a)}new ResizeObserver(()=>{v.resize(),w()}).observe(m),document.addEventListener("visibilitychange",()=>{y=performance.now()});function F(n){if(!document.hidden&&!d.open&&!t.paused)try{t.update(Math.max(0,n-y)/1e3);const a=q!==t.frame.tick;a&&(L(),!t.sailing&&document.activeElement===document.body&&(t.phase==="oris"&&t.cargo?o:i("go")).focus({preventScroll:!0})),(!k.matches||t.paused||a)&&w()}catch(a){u(()=>{throw a})}y=n,requestAnimationFrame(F)}v.resize(),L(),w(),requestAnimationFrame(F)}export{Z as mount};
