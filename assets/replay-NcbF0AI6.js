import{N as f,S as F,r as et}from"./trust-DTDlr73p.js";import{M as nt}from"./mapRenderer-C0eKa_Kl.js";const R=1e3;function st(t,e=R){return t==null||!Number.isFinite(t)||!Number.isFinite(e)||e<=0?null:t/e}function B(t,e=R,n=3){const s=st(t,e);if(s===null)return f;const r=s.toFixed(n),[o,d]=r.split("."),g=o.replace(/\B(?=(\d{3})+(?!\d))/g,",");return d!==void 0?`${g}.${d}`:g}function rt(t,e=R){return B(t,e,2)}function A(t){return t==null||!Number.isFinite(t)?f:Math.round(t).toString().replace(/\B(?=(\d{3})+(?!\d))/g,",")}function it(t,e=1){return t==null||!Number.isFinite(t)?f:t.toFixed(e)}class I extends Error{code;constructor(e,n){super(n),this.name="AdapterError",this.code=e}}function v(t){return typeof t=="object"&&t!==null&&!Array.isArray(t)?t:null}function a(t){return typeof t=="number"&&Number.isFinite(t)?t:null}function z(t){return typeof t=="boolean"?t:null}function $(t){return typeof t=="string"&&t.length>0?t:null}function V(t){const e=v(t);if(!e)return null;const n={};for(const s of Object.keys(e).sort()){const r=a(e[s]);r!==null&&(n[s]=r)}return n}function ot(t){if(!Array.isArray(t))return[];const e=[];for(const n of t){const s=v(n);if(!s)continue;const r=a(s.min),o=a(s.max),d=$(s.label);if(r===null||o===null||d===null)continue;const g=a(s.priceModifier)??a(s.price_modifier);e.push({min:r,max:o,label:d,priceModifier:g})}return e.sort((n,s)=>n.min-s.min)}function at(t){if(!Array.isArray(t))return[];const e=[];for(const n of t){const s=v(n);if(!s)continue;const r=$(s.id);r&&e.push({id:r,name:$(s.name)??r,pBaseMg:a(s.pBaseMg)??a(s.p_base),consumable:s.consumable===!0})}return e}function ct(t){if(!Array.isArray(t))return[];const e=[];for(const n of t){const s=v(n);if(!s)continue;const r=$(s.id);r&&e.push({id:r,name:$(s.name)??r,output:$(s.output),workerSlots:a(s.workerSlots)??a(s.worker_slots)})}return e}function lt(t){if(!Array.isArray(t))return[];const e=[];for(const n of t){const s=v(n);if(!s)continue;const r=$(s.id);r&&e.push({id:r,name:$(s.name)??r,role:$(s.role)})}return e}function dt(t){const e=v(t),n=a(e?.goldScale),s=a(e?.dayTicks),r=a(e?.portDistanceTicks);return{seed:a(e?.seed),ticks:a(e?.ticks),bot:$(e?.bot)??f,every:a(e?.every),startTick:a(e?.startTick)??0,goldScale:n!==null&&n>0?n:R,dayTicks:s!==null&&s>0?s:3600,portDistanceTicks:r!==null&&r>0?r:300,items:at(e?.items),buildings:ct(e?.buildings),npcs:lt(e?.npcs),trustBands:ot(e?.trustBands)}}function ut(t,e){if(!Array.isArray(t))return[];const n=[];for(const s of t){const r=v(s);if(!r)continue;const o=$(r.id)??"unknown",d=a(r.tileX)??0,g=a(r.tileY)??0;n.push({id:o,label:e.get(o)??o,tileX:d,tileY:g,workerCount:a(r.workerCount),progress:a(r.progress)})}return n}function pt(t){const e=v(t);if(!e)return null;const n=V(e.cargo)??{},s=Object.values(n).reduce((r,o)=>r+o,0);return{id:$(e.id)??"ship",x:a(e.x),y:a(e.y),cargo:n,cargoTotal:s,capacity:a(e.capacity),atHome:z(e.atHome),atOris:z(e.atOris),ticksToArrival:a(e.ticksToArrival)}}function ft(t,e){return t===null||e===null||e<=0?"na":t>=e?"good":t<e*.8?"low":"neutral"}function mt(t,e){if(t===null||e===null)return"na";const n=t-e;return Math.abs(n)<1e-6?"flat":n>0?"up":"down"}function ht(t,e,n,s){const r=v(t),o=new Map(n.map(i=>[i.id,i])),d=n.map(i=>i.id),g=new Set(d),b=new Set;if(r)for(const i of Object.keys(r))g.has(i)||b.add(i);if(e)for(const i of Object.keys(e))g.has(i)||b.add(i);for(const i of Array.from(b).sort())d.push(i);return d.map(i=>{const y=o.get(i),u=r?v(r[i]):null,k=a(u?.displayMg)??a(u?.display),T=s.get(i)??null,S=k!==null&&T!==null?k-T:null,x=y?.pBaseMg??null;return{itemId:i,name:y?.name??i,displayMg:k,prevDisplayMg:T,deltaMg:S,pBaseMg:x,stock:a(u?.stock),sRef:a(u?.sRef),trend:mt(k,T),tier:ft(k,x)}})}function gt(t,e,n){if(!Array.isArray(t))return[];const s=[];for(const r of t){const o=v(r);if(!o)continue;const d=$(o.id)??"unknown",g=e.get(d),b=a(o.trust),i=et(b,n);s.push({id:d,name:g?.name??d,role:g?.role??null,trust:b,trustBandLabel:i.label,trustTone:i.tone,trustEmoji:i.emoji,priceModifier:i.priceModifier,nearThresholdWarning:i.nearThresholdWarning,goldMg:a(o.goldMg)??a(o.gold),ships:a(o.ships),lastInteractionTick:a(o.lastInteractionTick)})}return s}function yt(t,e){const n=v(t);if(!n)return{treasuryGoldMg:e,inventory:null};const s=a(n.treasuryGoldMg)??a(n.goldMg)??a(n.gold)??e,r=V(n.inventory);return{treasuryGoldMg:s,inventory:r}}function kt(t,e){if(!Array.isArray(t))return[];const n=[];for(const s of t){if(typeof s=="string"&&s.length>0){n.push({tick:e,text:s});continue}const r=v(s);if(!r)continue;const o=$(r.text);if(!o)continue;const d=a(r.tick)??e;n.push({tick:d,text:o})}return n}function vt(t){const e=v(t);if(!e)throw new I("CORRUPT_FILE","File frames không hợp lệ: dữ liệu gốc phải là một JSON object.");if(e.formatVersion===void 0||e.formatVersion===null)throw new I("MISSING_VERSION",`File frames thiếu trường "formatVersion" (client yêu cầu formatVersion = ${F}).`);if(e.formatVersion!==F)throw new I("UNSUPPORTED_VERSION",`Không hỗ trợ formatVersion=${String(e.formatVersion)}. Client hiện hỗ trợ formatVersion=${F}.`);if(!Array.isArray(e.frames)||e.frames.length===0)throw new I("MISSING_FRAMES",'File frames không có mảng "frames" hợp lệ hoặc không chứa frame nào.');const n=dt(e.meta),s=new Map(n.buildings.map(i=>[i.id,i.name])),r=new Map(n.npcs.map(i=>[i.id,i.name?i:{...i,name:i.id}])),o=[];for(let i=0;i<e.frames.length;i++){const y=v(e.frames[i]);if(!y)throw new I("CORRUPT_FILE",`Frame tại vị trí ${i} bị hỏng (không phải object).`);const u=a(y.tick);if(u===null)throw new I("CORRUPT_FILE",`Frame tại vị trí ${i} thiếu trường số "tick".`);o.push({tick:u,rec:y})}o.sort((i,y)=>i.tick-y.tick);const d=[],g=[];let b=new Map;for(const{tick:i,rec:y}of o){const u=v(y.view),k=v(u?.city),T=V(u?.inventory),S=a(k?.treasuryGoldMg),x=ht(u?.prices,T,n.items,b),L=kt(u?.events,i);for(const P of L)g.push(P);const w={tick:i,hash:$(y.hash)??f,playerGoldMg:a(u?.playerGoldMg),playerWorkerCount:a(u?.playerWorkerCount),playerWorkerSlotsUsed:a(u?.playerWorkerSlotsUsed),playerFaucetTotalMg:a(u?.playerFaucetTotalMg),playerSinkTotalMg:a(u?.playerSinkTotalMg),cityPopulation:a(k?.population),cityLevel:a(k?.level),cityTreasuryGoldMg:S,popSatisfiedTicks:a(k?.popSatisfiedTicks),popShortageTicks:a(k?.popShortageTicks),inventory:T,buildings:ut(u?.buildings,s),ship:pt(u?.ship),prices:x,npcs:gt(u?.npcs,r,n.trustBands),oris:yt(u?.oris,S),events:L};d.push(w);const c=new Map;for(const P of x)c.set(P.itemId,P.displayMg);b=c}return{formatVersion:F,meta:n,frames:d,allEvents:g}}function bt(t){let e;try{e=JSON.parse(t)}catch(n){const s=n instanceof Error?n.message:String(n);throw new I("INVALID_JSON",`Không thể đọc JSON: ${s}`)}return vt(e)}const Y=[1,2,4,16];function Tt(t,e){if(t.length===0)return-1;if(e<=t[0].tick)return 0;const n=t.length-1;if(e>=t[n].tick)return n;let s=0,r=n;for(;s<=r;){const o=s+r>>>1,d=t[o].tick;if(d===e)return o;d<e?s=o+1:r=o-1}return Math.max(0,r)}function $t(t,e){if(t.length<=1)return{prevIndex:0,nextIndex:0,alpha:0};const n=Tt(t,e),s=t.length-1;if(n>=s)return{prevIndex:s,nextIndex:s,alpha:0};const r=t[n].tick,o=t[n+1].tick;if(e<=r||o<=r)return{prevIndex:n,nextIndex:n+1,alpha:0};const d=Math.max(0,Math.min(1,(e-r)/(o-r)));return{prevIndex:n,nextIndex:n+1,alpha:d}}function St(t,e){for(const n of t)if(n.tick>e)return n.tick;return null}function Et(t,e){for(let n=t.length-1;n>=0;n--)if(t[n].tick<e)return t[n].tick;return null}class xt{doc;currentTick;playing=!1;speed=1;constructor(e){this.doc=e,this.currentTick=e.frames[0]?.tick??0}get document(){return this.doc}get minTick(){return this.doc.frames[0]?.tick??0}get maxTick(){const e=this.doc.frames;return e[e.length-1]?.tick??0}get tick(){return this.currentTick}get isPlaying(){return this.playing}get currentSpeed(){return this.speed}setPlaying(e){e&&this.currentTick>=this.maxTick&&(this.currentTick=this.minTick),this.playing=e}togglePlay(){return this.setPlaying(!this.playing),this.playing}setSpeed(e){this.speed=e}seekToTick(e){const n=Math.max(this.minTick,Math.min(this.maxTick,e));this.currentTick=n}jumpToNextEvent(){const e=St(this.doc.allEvents,Math.floor(this.currentTick));return e!==null&&this.seekToTick(e),e}jumpToPrevEvent(){const e=Et(this.doc.allEvents,Math.ceil(this.currentTick));return e!==null&&this.seekToTick(e),e}advance(e){if(!this.playing||!Number.isFinite(e)||e<=0)return!1;const n=this.doc.meta.every??60,s=this.currentTick+e*n*this.speed;return s>=this.maxTick?(this.currentTick=this.maxTick,this.playing=!1,!0):(this.currentTick=s,!0)}getCurrentState(){const e=this.doc.frames,n=$t(e,this.currentTick);return{frame:e[n.prevIndex],nextFrame:e[n.nextIndex],frameIndex:n.prevIndex,alpha:n.alpha}}}function p(t){return t.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&#39;")}function Mt(t){switch(t.trend){case"up":return{symbol:"▲",cls:"trend-up",title:"Tăng so với frame trước"};case"down":return{symbol:"▼",cls:"trend-down",title:"Giảm so với frame trước"};case"flat":return{symbol:"■",cls:"trend-flat",title:"Không đổi so với frame trước"};default:return{symbol:"—",cls:"trend-na",title:"Chưa có frame trước để so sánh"}}}function wt(t,e){const n=B(t.playerGoldMg,e.goldScale,3),s=B(t.playerFaucetTotalMg,e.goldScale,2),r=B(t.playerSinkTotalMg,e.goldScale,2),o=A(t.cityPopulation),d=t.cityLevel!==null?`Cấp ${t.cityLevel}`:f,g=t.playerWorkerCount!==null?A(t.playerWorkerCount):f,b=t.playerWorkerSlotsUsed!==null?A(t.playerWorkerSlotsUsed):f,i=B(t.oris.treasuryGoldMg,e.goldScale,2);let y;if(t.oris.inventory===null)y=`<span class="na-pill" data-oris-inventory="${f}">${f}</span>`;else{const k=Object.entries(t.oris.inventory).filter(([,T])=>T>0);if(k.length===0)y='<span class="muted" data-oris-inventory="0">0 hàng</span>';else{const T=new Map(e.items.map(x=>[x.id,x.name])),S=k.slice(0,5).map(([x,L])=>`${p(T.get(x)??x)}: ${A(L)}`).join(" · ");y=`<span data-oris-inventory="${k.length}">${S}</span>`}}let u;if(!t.ship)u=f;else if(t.ship.atHome)u=`Đậu Cảng Nhà · Hàng ${t.ship.cargoTotal}/${t.ship.capacity??f}`;else if(t.ship.atOris)u=`Đậu Cảng Oris · Hàng ${t.ship.cargoTotal}/${t.ship.capacity??f}`;else{const k=t.ship.x===0?"Nhà → Oris":"Oris → Nhà",T=t.ship.ticksToArrival!==null?`còn ${t.ship.ticksToArrival}t`:f;u=`Đang chạy (${k}, ${T}) · Hàng ${t.ship.cargoTotal}/${t.ship.capacity??f}`}return`
    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">Vàng người chơi</div>
        <div class="kpi-value gold-text" data-player-gold="${p(n)}">${p(n)} <span class="unit">g</span></div>
        <div class="kpi-sub">Faucet +${p(s)} · Sink -${p(r)}</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">Dân số / Cấp</div>
        <div class="kpi-value" data-city-pop="${p(o)}">${p(o)} <span class="level-badge">${p(d)}</span></div>
        <div class="kpi-sub">Workers: ${p(g)} (slots ${p(b)}) · ${t.buildings.length} công trình</div>
      </div>
    </div>
    <div class="info-rows">
      <div class="info-row">
        <span class="info-key">Tàu</span>
        <span class="info-val">${p(u)}</span>
      </div>
      <div class="info-row">
        <span class="info-key">Ngân khố Oris</span>
        <span class="info-val">${p(i)} g</span>
      </div>
      <div class="info-row">
        <span class="info-key">Kho Oris</span>
        <span class="info-val">${y}</span>
      </div>
    </div>
  `}function It(t,e){return t.prices.length===0?`<div class="empty-note">Không có dữ liệu thị trường (${f}).</div>`:`
    <table class="data-table">
      <thead>
        <tr>
          <th>Mặt hàng</th>
          <th class="col-num">Kho nhà</th>
          <th class="col-num">Giá (g)</th>
          <th class="col-num">Tồn / S_ref</th>
        </tr>
      </thead>
      <tbody>${t.prices.map(s=>{const r=t.inventory?t.inventory[s.itemId]:void 0,o=r!==void 0?A(r):f,d=rt(s.displayMg,e.goldScale),g=s.stock!==null?A(s.stock):f,b=s.sRef!==null?A(s.sRef):f,i=Mt(s);return`
        <tr>
          <td class="col-name">${p(s.name)}</td>
          <td class="col-num">${p(o)}</td>
          <td class="col-num price-tier-${s.tier}">
            <span class="price-val">${p(d)}</span>
            <span class="trend ${i.cls}" title="${p(i.title)}">${i.symbol}</span>
          </td>
          <td class="col-num muted">${p(g)} / ${p(b)}</td>
        </tr>
      `}).join("")}</tbody>
    </table>
  `}function Pt(t){return t===null?50:Math.max(0,Math.min(100,(t+100)/200*100))}function Nt(t){const e=it(t.trust,1),n=Pt(t.trust),s=t.nearThresholdWarning?'<span class="warn-icon" title="Sắp rơi xuống ngưỡng trust thấp hơn">⚠</span>':"",r=t.priceModifier!==null?`${t.priceModifier>0?"+":""}${Math.round(t.priceModifier*100)}% giá`:"";return`
    <div class="npc-card">
      <div class="npc-head">
        <span class="npc-name">${p(t.trustEmoji)} ${p(t.name)} ${s}</span>
        <span class="trust-pill tone-${t.trustTone}">${p(t.trustBandLabel)}</span>
      </div>
      <div class="trust-track" aria-label="Trust bar">
        <div class="trust-marker" style="left: ${n.toFixed(1)}%"></div>
      </div>
      <div class="npc-foot">
        <span>Trust: <strong>${p(e)}</strong></span>
        <span class="muted">${p(r)}</span>
      </div>
    </div>
  `}function At(t){return t.npcs.length===0?`<div class="empty-note">Chưa có dữ liệu NPC trong frame này (${f}).</div>`:`<div class="npc-list">${t.npcs.map(Nt).join("")}</div>`}function Lt(t,e){const n=t.filter(o=>o.tick<=e);return n.length===0?`<div class="empty-note">Chưa có sự kiện nào tới tick ${Math.floor(e)}.</div>`:`<div class="event-list">${n.slice(-25).reverse().map(o=>`
      <button type="button" class="event-item" data-jump-tick="${o.tick}">
        <span class="event-tick">t=${o.tick}</span>
        <span class="event-text">${p(o.text)}</span>
      </button>
    `).join("")}</div>`}function Bt(t){t.innerHTML=`
    <header class="topbar">
      <div class="brand">
        <h1>Harbor Economy — Replay Viewer</h1>
        <span class="readonly-badge">Read-Only</span>
      </div>
      <div class="meta-strip" id="meta-strip">Chưa nạp file frames</div>
      <div class="file-controls">
        <label class="file-btn">
          Mở file frames (.json)
          <input type="file" id="file-input" accept=".json,application/json" />
        </label>
      </div>
    </header>

    <div class="error-banner" id="error-banner" role="alert"></div>

    <main class="workspace">
      <section class="map-stage">
        <canvas id="map-canvas"></canvas>
      </section>
      <aside class="sidebar">
        <section class="panel">
          <h2 class="panel-title">Kinh tế &amp; Thành phố</h2>
          <div id="panel-overview" class="empty-note">Chọn file frames hoặc mở với ?src=...</div>
        </section>
        <section class="panel">
          <h2 class="panel-title">Kho nhà &amp; Thị trường</h2>
          <div id="panel-market" class="empty-note">—</div>
        </section>
        <section class="panel">
          <h2 class="panel-title">Quan hệ NPC (Trust)</h2>
          <div id="panel-npcs" class="empty-note">—</div>
        </section>
        <section class="panel">
          <h2 class="panel-title">
            <span>Sự kiện gần nhất</span>
            <span class="muted" id="event-count">0</span>
          </h2>
          <div id="panel-events" class="empty-note">—</div>
        </section>
      </aside>
    </main>

    <footer class="scrubber">
      <button type="button" class="btn btn-primary" id="btn-play" disabled>Phát</button>
      <button type="button" class="btn" id="btn-prev-event" disabled title="Nhảy về sự kiện trước">◀ Event</button>
      <button type="button" class="btn" id="btn-next-event" disabled title="Nhảy tới sự kiện sau">Event ▶</button>
      <div class="speed-group" id="speed-group">
        ${Y.map(e=>`<button type="button" class="speed-btn${e===1?" active":""}" data-speed="${e}">x${e}</button>`).join("")}
      </div>
      <div class="slider-wrap">
        <input type="range" id="tick-slider" min="0" max="0" step="1" value="0" disabled />
        <span class="tick-readout" id="tick-readout">Tick 0 / 0</span>
      </div>
      <span class="hash-readout" id="hash-readout">hash: ${f}</span>
    </footer>
  `}function Ct(){const t=document.getElementById("app");if(!t)return;Bt(t);const e=document.getElementById("map-canvas"),n=document.getElementById("file-input"),s=document.getElementById("error-banner"),r=document.getElementById("meta-strip"),o=document.getElementById("panel-overview"),d=document.getElementById("panel-market"),g=document.getElementById("panel-npcs"),b=document.getElementById("panel-events"),i=document.getElementById("event-count"),y=document.getElementById("btn-play"),u=document.getElementById("btn-prev-event"),k=document.getElementById("btn-next-event"),T=document.getElementById("speed-group"),S=document.getElementById("tick-slider"),x=document.getElementById("tick-readout"),L=document.getElementById("hash-readout"),w=new nt(e);w.resize(),w.renderEmpty("Nạp file frames (.json) hoặc thêm ?src=<url> để xem replay");let c=null,P=1,D=[],O=-1,j=0;function H(l){if(!l){s.textContent="",s.classList.remove("visible");return}s.textContent=l,s.classList.add("visible")}function U(l){y.disabled=!l,u.disabled=!l,k.disabled=!l,S.disabled=!l}function M(l=!1){if(!c)return;const{frame:m,nextFrame:h,frameIndex:E,alpha:G}=c.getCurrentState(),N=c.document,_=Math.round(c.tick);w.render({frame:m,nextFrame:h,alpha:G,meta:N.meta,populationSeries:D}),S.value=String(_);const Z=(_/N.meta.dayTicks).toFixed(2);x.textContent=`Tick ${_} / ${c.maxTick} (Ngày ${Z})`,L.textContent=`hash: ${m.hash}`,y.textContent=c.isPlaying?"Tạm dừng":"Phát",(l||E!==O)&&(O=E,o.innerHTML=wt(m,N.meta),d.innerHTML=It(m,N.meta),g.innerHTML=At(m),b.innerHTML=Lt(N.allEvents,m.tick),i.textContent=`${N.allEvents.filter(tt=>tt.tick<=m.tick).length}/${N.allEvents.length}`,document.body.dataset.loadedTick=String(m.tick),document.body.dataset.frameHash=m.hash)}function Q(l,m){H(null),c=new xt(l),c.setSpeed(P),D=l.frames.map(E=>({tick:E.tick,pop:E.cityPopulation})),O=-1,S.min=String(c.minTick),S.max=String(c.maxTick),S.step="1",m!==void 0&&Number.isFinite(m)&&c.seekToTick(m);const h=l.meta;r.textContent=`v${l.formatVersion} · seed=${h.seed??f} · bot=${h.bot} · ticks=${h.ticks??f} · every=${h.every??f} · frames=${l.frames.length}`,U(!0),M(!0)}function W(l,m){try{const h=bt(l);Q(h,m)}catch(h){c=null,U(!1);const E=h instanceof I?`[${h.code}] ${h.message}`:h instanceof Error?h.message:String(h);H(E),w.renderEmpty("Không thể nạp file frames — xem thông báo lỗi phía trên")}}n.addEventListener("change",async()=>{const l=n.files?.[0];if(!l)return;const m=await l.text();W(m)}),y.addEventListener("click",()=>{c&&(c.togglePlay(),M())}),u.addEventListener("click",()=>{c&&(c.setPlaying(!1),c.jumpToPrevEvent(),M(!0))}),k.addEventListener("click",()=>{c&&(c.setPlaying(!1),c.jumpToNextEvent(),M(!0))}),T.addEventListener("click",l=>{const h=l.target?.closest("[data-speed]");if(!h)return;const E=Number(h.dataset.speed);Y.includes(E)&&(T.querySelectorAll(".speed-btn").forEach(G=>G.classList.remove("active")),h.classList.add("active"),P=E,c&&c.setSpeed(E))}),S.addEventListener("input",()=>{c&&(c.setPlaying(!1),c.seekToTick(Number(S.value)),M(!0))}),b.addEventListener("click",l=>{const h=l.target?.closest("[data-jump-tick]");if(!h||!c)return;const E=Number(h.dataset.jumpTick);Number.isFinite(E)&&(c.setPlaying(!1),c.seekToTick(E),M(!0))}),window.addEventListener("resize",()=>{w.resize(),c?M():w.renderEmpty("Nạp file frames (.json) hoặc thêm ?src=<url> để xem replay")}),window.addEventListener("keydown",l=>{c&&(l.target instanceof HTMLInputElement||l.target instanceof HTMLTextAreaElement||(l.code==="Space"?(l.preventDefault(),c.togglePlay(),M()):l.code==="ArrowRight"?(c.setPlaying(!1),c.seekToTick(c.tick+(c.document.meta.every??60)),M(!0)):l.code==="ArrowLeft"&&(c.setPlaying(!1),c.seekToTick(c.tick-(c.document.meta.every??60)),M(!0))))});function K(l){const m=j>0?Math.min(.1,(l-j)/1e3):0;j=l,c&&c.isPlaying&&c.advance(m)&&M(),window.requestAnimationFrame(K)}window.requestAnimationFrame(K);const q=new URLSearchParams(window.location.search),C=q.get("src"),J=q.get("tick"),X=J!==null?Number(J):void 0;C&&(w.renderEmpty(`Đang tải ${C}...`),fetch(C).then(l=>{if(!l.ok)throw new Error(`Không tải được "${C}" (HTTP ${l.status})`);return l.text()}).then(l=>W(l,X)).catch(l=>{const m=l instanceof Error?l.message:String(l);H(m),w.renderEmpty("Lỗi tải file từ ?src=")}))}Ct();
