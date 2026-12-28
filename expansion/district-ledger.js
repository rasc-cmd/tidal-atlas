T.attachLedger=function({$,el,round,state,choose}){
  const fields={
    "01":[["waiting","岸上候船"],["transfer","码头换乘"],["delivered","累计送达"]],
    "02":[["delivered","累计送电"]],"03":[["storage","湿地存水"],["diverted","累计分洪"],["peakFlood","积水峰值"]],
    "04":[["reserve","备用电量"],["unserved","未满足的关键负荷"]],"05":[["demand","累计需水"],["delivered","累计兑现供水"]],
    "06":[["ice","冷藏储冰"],["lossByDock","累计货损"]],"07":[["queue","待通行队列"]],
    "08":[["posts.overdue","逾期照护量"],["posts.received","累计照护需求"],["posts.served","累计已照护"]],
    "09":[["receipts","累计签收"],["orders","订货量"]],"10":[["debt","未清偿债务"],["works","公共工程"]],
    "11":[["pool","梯田存水"],["level","梯田等级"]],"12":[["debt","公共服务欠账"],["shifts","支援班次"]],
    "13":[["beacons","航标状态"]],"14":[["precision","观测精度"]],"15":[["stock","分仓库存"],["requested","累计订单"],["served","累计交付"]],
    "16":[["pending","待修订单"],["filled","已完成订单"]],"17":[["work","有效协作小时"]],
    "18":[["signal","当前信号"],["silent","连续静默小时"],["reports","收到的回执"]],
    "19":[["scrap","待回收旧件"],["queue","待处理件"],["fixed","累计修复"]],"20":[["lenses","灯组透光状态"]]
  };
  const wrap=el("details",undefined,"paper island-ledger");wrap.id="islandLedger";
  const head=el("summary","查看六区合约账本"),body=el("div"),select=el("select");select.id="ledgerField";
  const label=el("label","查看哪一项地区数据");label.htmlFor=select.id;
  const bars=el("div",undefined,"ledger-bars"),hint=el("p","条形长度按本项六区最大读数缩放。点击地名可选中该区。");hint.className="hint";
  body.append(label,select,bars,hint);wrap.append(head,body);$("ending").before(wrap);
  let last=null;
  function entries(s){
    const m=T.missionOf(s);if(!m)return [];
    const parts=m.parts||[m],out=[];
    for(const part of parts){
      const data=m.parts?s.m.parts[part.id]:s.m;
      for(const [key,name] of fields[part.id]||[]){
        const [prop,sub]=key.split("."),arr=data[prop];
        if(!Array.isArray(arr)||arr.length!==6)continue;
        const vals=arr.map(v=>sub?v?.[sub]:v);if(!vals.every(Number.isFinite))continue;
        out.push({id:part.id+"-"+key,label:(m.parts?part.name+" · ":"")+name,vals});
      }
    }
    return out;
  }
  function display(){
    const s=state(),all=entries(s);
    if(!all.length){bars.replaceChildren(el("p","此时尚无地区分项读数。"));return;}
    const old=select.value;
    select.replaceChildren(...all.map(x=>{const o=el("option",x.label);o.value=x.id;return o;}));
    const chosen=all.find(x=>x.id===old)||all[0];select.value=chosen.id;
    const max=Math.max(1,...chosen.vals);
    bars.replaceChildren(...s.districts.map((d,i)=>{
      const b=el("button",undefined,"ledger-row");b.type="button";const line=el("i"),fill=el("span");
      fill.style.width=Math.max(0,chosen.vals[i]/max*100)+"%";line.append(fill);
      b.append(el("span",d.name),line,el("b",round(chosen.vals[i])));b.onclick=()=>choose(i);return b;
    }));
    last=s;
  }
  select.onchange=display;wrap.ontoggle=()=>{if(wrap.open)display();};
  return {paint(panel){const s=state();wrap.hidden=!s.missionId;if(panel==="ops"&&wrap.open&&s.missionId&&last!==s)display();}};
};
