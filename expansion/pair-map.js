T.attachPairMap=function({$,el,round,pairs,openPair}){
  const ids=Object.keys(T.missions).sort(),keys=Object.keys(pairs).sort();
  const box=el("details",undefined,"paper map-atlas");box.id="pairAtlas";
  const summary=el("summary","打开联合委托配对图　·　"+keys.length+" 份已存班表"),layout=el("div",undefined,"pair-map-layout");
  const cv=el("canvas");cv.id="pairMatrix";cv.width=cv.height=720;cv.setAttribute("aria-label","二十份合约的配对图，每格是一组可重演的联合委托。也可通过组合选择框操作。");
  const side=el("div"),title=el("h3"),result=el("p"),selector=el("select"),pick=el("button","采用选中的搭配");
  selector.id="matrixChoice";pick.id="matrixPick";const label=el("label","按编号选择搭配");label.htmlFor=selector.id;
  let id=keys.includes("01+06")?"01+06":keys[0];
  const colors=["#869f9b","#d2a260","#277465"];
  const wins=Object.values(pairs).filter(r=>Math.min(r.verified.a,r.verified.b)>=70).length;
  side.append(el("div","JOINT ATLAS","overline"),el("h2","哪些任务能共用一班资源？"),el("p","在各自的参考种子上，目前有 "+wins+" 组找到双验收班表。每格是一次实际排班结果；颜色较浅的组合仍可重新推演。"));
  const legend=el("div",undefined,"matrix-legend");["两项待改进","一项达标","两项达标"].forEach((t,i)=>{const a=el("span",t);a.style.setProperty("--swatch",colors[i]);legend.append(a);});
  side.append(legend,label,selector,title,result,pick);layout.append(cv,side);box.append(summary,layout);
  $("contracts").querySelector(".catalog-layout").before(box);box.hidden=!keys.length;
  for(const k of keys){const [a,b]=k.split("+");const o=el("option",a+" "+T.missions[a].name+"　×　"+b+" "+T.missions[b].name);o.value=k;selector.append(o);}
  const margin=51,cell=32;
  function draw(){
    if(!id)return;
    const c=cv.getContext("2d");c.fillStyle="#f4f2e8";c.fillRect(0,0,720,720);c.font="600 16px Consolas,monospace";c.textAlign="center";c.textBaseline="middle";
    for(let i=0;i<20;i++){
      c.fillStyle="#456660";c.fillText(ids[i],margin+i*cell+cell/2,margin-15);c.fillText(ids[i],margin-20,margin+i*cell+cell/2);
      for(let j=0;j<20;j++){
        const k=T.jointId(ids[i],ids[j]),entry=pairs[k];let color="#e7e9df";
        if(entry){const v=entry.verified;color=colors[Number(v.a>=70)+Number(v.b>=70)];}
        const x=margin+j*cell,y=margin+i*cell;c.fillStyle=color;c.fillRect(x+2,y+2,cell-4,cell-4);
        if(k===id){c.strokeStyle="#153b42";c.lineWidth=4;c.strokeRect(x+2,y+2,cell-4,cell-4);c.fillStyle="#fff5d6";c.beginPath();c.arc(x+cell/2,y+cell/2,4,0,2*Math.PI);c.fill();}
      }
    }
    const [a,b]=id.split("+"),r=pairs[id],v=r.verified;selector.value=id;
    title.textContent=a+" "+T.missions[a].name+" × "+b+" "+T.missions[b].name;
    result.textContent="种子 "+r.seed+"，第 72 小时甲约 "+round(v.a)+" 分，乙约 "+round(v.b)+" 分。预计共支出 "+round(v.spent)+" 点。";
  }
  cv.onclick=e=>{const r=cv.getBoundingClientRect(),j=Math.floor(((e.clientX-r.left)*cv.width/r.width-margin)/cell),i=Math.floor(((e.clientY-r.top)*cv.height/r.height-margin)/cell);
    if(i<0||j<0||i>=20||j>=20||i===j)return;const k=T.jointId(ids[i],ids[j]);if(pairs[k]){id=k;draw();}};
  selector.onchange=()=>{id=selector.value;draw();};box.ontoggle=()=>{if(box.open)draw();};pick.onclick=()=>{if(id)openPair(...id.split("+"));};
};
