/* Data-driven statistics, archive filters, player and team profiles.
   All numerical data is read from f1.json or results.json. */
(async () => {
  'use strict';
  const app=window.F1App;
  const {el,render,url,playerToken,teamToken}=app;
  const page=app.page;
  const percent=n=>n===null||n===undefined?'–':`${n} %`;
  const orderByYear=(list)=>[...list].sort((a,b)=>b.year-a.year);
  const svgNS='http://www.w3.org/2000/svg';
  function svg(tag,attrs={},...children){
    const node=document.createElementNS(svgNS,tag);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,String(value));
    node.append(...children.flat().map(c=>c instanceof Node?c:String(c)));
    return node;
  }
  let playerByName=new Map();
  function playerLink(name){
    const player=playerByName.get(name);
    if(!player || player.count===0)return name;
    return el('a',{class:'player-link',href:url(`Players/${player.id}.html`),style:{'--player':playerToken(player.id)}},el('span',{class:'player-dot','aria-hidden':'true'}),name);
  }
  function cellContent(value){
    if(value===null||value===undefined)return '–';
    if(typeof value!=='object'||value instanceof Node)return value;
    if(value.player)return playerLink(value.player);
    if(value.parts){return value.parts.flatMap((part,i)=>[i?' ':'',typeof part==='object'?el('i',{},part.italic):part]);}
    return String(value);
  }
  function makeTable(columns,rows,attrs={},makeCell=null){
    const headers=columns.map(col=>typeof col==='object'?col:{label:col});
    const header=el('thead',{},el('tr',{},headers.map(col=>el('th',{scope:'col','data-question':col.question},col.label))));
    const tbody=el('tbody',{},rows.map((row,ri)=>{
      const values=Array.isArray(row)?row:row.values;
      return el('tr',{'data-player':row.player},values.map((value,ci)=>{
        const extra=makeCell?.(value,ci,ri)||{};
        const tag=extra.tag||'td';delete extra.tag;
        return el(tag,{'data-question':headers[ci]?.question,...extra},cellContent(value));
      }));
    }));
    const {caption,...tableAttrs}=attrs;
    return el('table',tableAttrs,caption?el('caption',{},caption):null,header,tbody);
  }
  const scroll=(table,label='Vieritettävä tilastotaulukko')=>el('div',{class:'stats-scroll',role:'region',tabindex:'0','aria-label':label},table);
  const metrics=(items,css='',style={})=>el('div',{class:`metric-grid${css?' '+css:''}`,style},items.map(([label,value])=>el('div',{class:'metric'},el('span',{},label),el('strong',{},value))));
  const section=(title,...children)=>el('section',{class:'stats-card'},el('h2',{},title),children);
  const summary=(year,meta)=>el('summary',{},el('span',{class:'season-year'},year),el('span',{class:'season-meta'},meta));
  const resultLink=(query='')=>url(`results.html${query?'?'+query:''}`);
  function gameModel(data){
    playerByName=new Map(data.players.map(p=>[p.name,p]));
    const seasons=orderByYear(data.seasons);
    const completedSeasons=seasons.filter(s=>s.status!=='predictions');
    const completedYears=completedSeasons.map(s=>s.year).sort((a,b)=>a-b);
    const years=[...new Set([...completedYears,...Object.keys(data.participation||{}).map(Number),data.prediction.season])].sort((a,b)=>a-b);
    const players=data.players.map(p=>{
      const history=completedSeasons.flatMap(s=>s.standings.filter(row=>row.player===p.name).map(row=>({...row,year:s.year})));
      const wins=history.filter(row=>row.rank===1).length;
      const second=history.filter(row=>row.rank===2).length;
      const third=history.filter(row=>row.rank===3).length;
      const points=history.reduce((sum,row)=>sum+row.points,0);
      const questionWins=history.reduce((sum,row)=>sum+(row.countback?.first||0),0);
      const questionSeconds=history.reduce((sum,row)=>sum+(row.countback?.second||0),0);
      const questionThirds=history.reduce((sum,row)=>sum+(row.countback?.third||0),0);
      return {...p,history,wins,second,third,podiums:wins+second+third,points,questionWins,questionSeconds,questionThirds,count:history.length,average:history.length?Math.round(points/history.length):0,best:history.length?Math.min(...history.map(row=>row.rank)):null};
    });
    playerByName=new Map(players.map(p=>[p.name,p]));
    return {data,seasons,completedYears,years,players,playerByName};
  }
  function chart(model,players,metric,legend=false){
    const years=model.completedYears;
    const rank=metric==='rank',pct=metric==='percent';
    const all=model.players.flatMap(p=>p.history);
    const series=players.flatMap(p=>p.history);
    const maxRank=Math.max(2,...all.map(r=>r.rank));
    const highest=Math.max(0,...series.map(r=>r.points));
    const step=highest<=25?10:highest<=100?25:50;
    const top=rank?maxRank:pct?100:Math.max(step,Math.ceil(highest/step)*step);
    const ticks=rank?Array.from({length:maxRank},(_,i)=>i+1):Array.from({length:Math.round(top/(pct?25:step))+1},(_,i)=>i*(pct?25:step));
    const X=year=>years.length<2?410:48+(year===undefined?0:years.indexOf(year))/(years.length-1)*727;
    const Y=v=>rank?30+(v-1)/(maxRank-1)*225:255-v/top*225;
    const title=rank?'Sijoitukset vuosittain':pct?'Osuus maksimipisteistä vuosittain':'Pisteet vuosittain';
    const graph=svg('svg',{viewBox:'0 0 800 300',class:'race-chart',role:'img','aria-label':title},
      ticks.flatMap(t=>[svg('line',{class:'chart-grid',x1:48,x2:775,y1:Y(t),y2:Y(t)}),svg('text',{x:36,y:Y(t)+4,'text-anchor':'end'},pct?percent(t):t)]),
      years.map(y=>svg('text',{x:X(y),y:282,'text-anchor':'middle'},y)),
      players.map(p=>{
        const nodes=[];let previous=null,previousYear=null;
        years.forEach(year=>{
          const entry=p.history.find(r=>r.year===year);
          if(!entry)return;
          const v=entry[metric];if(v===null||v===undefined)return;
          const point=[X(year),Y(v)];
          if(previous){
            const gap=year-previousYear>1;
            nodes.push(svg('path',{class:'chart-line',d:`M ${previous[0]} ${previous[1]} L ${point[0]} ${point[1]}`,'stroke-dasharray':gap?'1 7':'none','stroke-linecap':'round'},
              gap?svg('title',{},`${p.name} · ${previousYear}–${year}: välissä ei tulosta`):''));
          }
          nodes.push(svg('circle',{class:'chart-point',cx:point[0],cy:point[1],r:5},svg('title',{},`${p.name} · ${year}: ${pct?percent(v):v}`)));
          previous=point;previousYear=year;
        });
        return svg('g',{'data-series':p.name,style:`--series:${playerToken(p.id)}`},nodes);
      }));
    const legendEl=legend?el('div',{class:'chart-legend','aria-label':'Näytä tai piilota pelaaja'},players.map(p=>el('button',{class:'legend-toggle',type:'button','aria-pressed':'true','data-toggle-series':p.name,style:{'--player':playerToken(p.id)}},el('span',{class:'player-dot'}),p.name))):null;
    if(legendEl)legendEl.addEventListener('click',event=>{
      const button=event.target.closest('button[data-toggle-series]');if(!button)return;
      const show=button.getAttribute('aria-pressed')!=='true';button.setAttribute('aria-pressed',String(show));
      graph.querySelectorAll('[data-series]').forEach(group=>{if(group.dataset.series===button.dataset.toggleSeries)group.classList.toggle('series-off',!show);});
    });
    return el('div',{class:'chart-box'},legendEl,el('div',{class:'chart-scroll'},graph),el('p',{class:'stats-note'},'Pisteviiva yhdistää tulokset niiden kausien yli, joilta pelaajalla ei ole tulosta.'));
  }
  function barChart(standings){
    const max=Math.max(1,...standings.map(r=>r.points));
    return el('div',{class:'bar-chart','aria-label':'Pisteet pelaajittain'},standings.map(row=>el('div',{class:'bar-row'},el('span',{},playerLink(row.player)),el('div',{class:'bar-track'},el('span',{style:{width:`${Math.max(0,row.points/max*100)}%`,background:playerToken(playerByName.get(row.player)?.id||'unknown')}})),el('strong',{},row.points))));
  }
  function sortTables(){
    document.querySelectorAll('[data-sortable]').forEach(table=>{
      const headers=[...table.querySelectorAll('thead th')],tbody=table.tBodies[0];
      headers.forEach((th,index)=>{
        const button=el('button',{type:'button',class:'sort-btn'},th.textContent);th.replaceChildren(button);
        button.addEventListener('click',()=>{
          const previous=th.getAttribute('aria-sort');
          const dir=previous==='descending'?'ascending':previous==='ascending'?'descending':index===0?'ascending':'descending';
          headers.forEach(h=>h.removeAttribute('aria-sort'));th.setAttribute('aria-sort',dir);
          [...tbody.rows].sort((a,b)=>{
            const aa=a.cells[index].textContent.trim(),bb=b.cells[index].textContent.trim();
            const n=index===0?aa.localeCompare(bb,'fi'):(parseFloat(aa)||0)-(parseFloat(bb)||0);
            return dir==='ascending'?n:-n;
          }).forEach(row=>tbody.append(row));
        });
      });
    });
  }
  function renderStatistics(model){
    const {seasons,years,completedYears,data}=model;
    const players=model.players.filter(p=>p.count>0);
    render('summary-metrics',metrics([['Päättyneet kaudet',String(completedYears.length)],['Pelaajat',String(players.length).padStart(2,'0')],['Eniten voittoja',Math.max(0,...players.map(p=>p.wins))]]));
    const rankingRows=players.map(p=>[playerLink(p.name),...years.map(y=>p.history.find(h=>h.year===y)?.rank??((data.participation?.[y]||[]).includes(p.name)?'✓':'–'))]);
    render('rankings',makeTable(['Pelaaja',...years],rankingRows,{id:'mainTable'},(value,i)=>i&&typeof value==='number'&&value<=3?{class:`rank-${value}`}:value==='✓'?{title:'Osallistuminen merkitty; sijoitus ei vielä saatavilla'}:{}));
    const rankNote=document.querySelector('.stats-card .stats-note');
    if(rankNote&&completedYears.length)rankNote.textContent=`– Ei osallistunut · ✓ Osallistuminen merkitty, sijoitus ei saatavilla. Kaavio näyttää päättyneet kaudet ${completedYears[0]}–${completedYears.at(-1)}.`;
    render('rank-chart',chart(model,players,'rank',true));
    const ordered=[...players].sort((a,b)=>b.points-a.points||b.wins-a.wins||a.name.localeCompare(b.name,'fi'));
    render('overall',makeTable(['Nimi','Voitot','2. sijat','3. sijat','Podiumit','Kysymysvoitot','Kys. 2. sijat','Kys. 3. sijat','Pisteet','Pisteet / Maksimipisteet','Pisteet / Vuosi','Vuodet'],ordered.map(p=>[playerLink(p.name),p.wins,p.second,p.third,p.podiums,p.questionWins,p.questionSeconds,p.questionThirds,p.points,percent(p.overallPercent),p.average,p.count]),{id:'statsTable','data-sortable':true}));
    render('annual-statistics',seasons.filter(s=>s.status!=='predictions').map(s=>{
      const standings=[...s.standings].sort((a,b)=>a.rank-b.rank);
      return el('details',{class:'stats-card season-stats',id:`stats-${s.year}`},summary(s.year,`${standings.length} pelaajaa · Voittaja: ${standings[0]?.player||'–'}`),
        el('div',{class:'season-content'},el('div',{class:'season-grid'},scroll(makeTable(['Nimi','Pisteet','%'],standings.map(r=>[playerLink(r.player),r.points,percent(r.percent)]))),barChart(standings)),el('a',{class:'stats-text-link',href:resultLink(`year=${s.year}`)},'Katso kauden vastaukset →')));
    }));
    sortTables();
  }
  async function renderArchive(model){
    const archive=await app.load('prediction-archive');
    const merged=new Map(archive.seasons.filter(s=>s.status==='final').map(s=>[s.year,s]));
    model.seasons.forEach(s=>{
      if(s.archive){merged.set(s.year,s.archive);return;}
      if(merged.has(s.year))return;
      let number=0;
      const questions=s.categories.flatMap(c=>c.blocks.filter(b=>b.table?.type==='answers').map(b=>({
        id:`${s.year}-q${++number}`,number,topic:c.name,text:b.table.label||c.questions.join('\n'),scoring:{applied:'Katso kauden alkuperäiset pisteytysohjeet.'},correctAnswer:'',
        answers:b.table.rows.map(r=>({player:r.player,playerId:model.players.find(p=>p.name===r.player)?.id,answer:r.values.slice(1,-1).map(v=>v??'').join('\n'),points:s.status==='final'?r.values.at(-1):null}))
      })));
      if(questions.length)merged.set(s.year,{year:s.year,status:s.status,standings:s.standings.map(r=>({...r,playerId:model.players.find(p=>p.name===r.player)?.id})),questions});
    });
    const seasons=orderByYear([...merged.values()]);
    if(!seasons.length){render('archive',el('p',{},'Ei vielä julkaistuja ennustuksia.'));return;}
    // Archive entries group multiple questions under one scored category.
    seasons.forEach(season=>{
      let number=1;
      [...season.questions].sort((a,b)=>a.number-b.number).forEach(q=>{
        const first=number;
        q.displayText=q.text.split('\n').map(line=>{
          if(!line.trim()||line.trim().startsWith('(')||q.topic==='Bingo')return line;
          return `${number++}. ${line}`;
        }).join('\n');
        q.questionRange=q.topic==='Bingo'?'Bingo':first===number-1?String(first):`${first}–${number-1}`;
        q.questionLabel=q.topic==='Bingo'?'Bingo':`${first===number-1?'Kysymys':'Kysymykset'} ${q.questionRange}`;
      });
    });
    const params=new URLSearchParams(location.search);
    let selected=seasons.find(s=>String(s.year)===params.get('year'))||seasons[0];
    const yearSelect=document.querySelector('#filter-year'),player=document.querySelector('#filter-player'),category=document.querySelector('#filter-category'),question=document.querySelector('#filter-question');
    yearSelect.parentElement.hidden=true;
    document.querySelector('#expand-results').parentElement.remove();
    document.querySelector('.filter-panel .stats-note').textContent='Rajaa alla näkyviä vastauksia. Kausitulokset ja pistekertymä näyttävät koko kauden.';
    document.querySelector('.filter-heading h2').textContent='Etsi vastauksia';
    const panel=document.querySelector('.filter-panel');panel.classList.add('story-filters');
    const years=el('nav',{class:'story-years','aria-label':'Valitse kausi'},seasons.map(s=>{
      const b=el('button',{type:'button','data-year':s.year},String(s.year));
      b.addEventListener('click',()=>{selected=s;player.value=category.value=question.value='';draw();});return b;
    }));
    const story=el('section',{class:'season-story','aria-label':'Kauden tarina'});
    const cards=el('section',{class:'story-questions','aria-label':'Kysymykset ja vastaukset'});
    render('archive',el('div',{class:'story-workspace'},years,story,panel,cards));
    document.querySelector('.stats-hero p').textContent='Valitse vuosi ja seuraa, miten kysymysten pisteet ratkaisivat ennustuspelin.';
    document.querySelector('.stats-hero .eyebrow').textContent='ARKISTO';
    function filters(){
      const old=[player.value,category.value,question.value];
      player.replaceChildren(new Option('Kaikki pelaajat',''),...[...new Set(selected.questions.flatMap(q=>q.answers.map(a=>a.player)))].map(name=>new Option(name,name)));
      category.replaceChildren(new Option('Kaikki kategoriat',''),...selected.questions.map(q=>new Option(q.topic,q.topic)));
      question.replaceChildren(new Option('Kaikki kysymykset',''),...selected.questions.map(q=>new Option(`${q.questionLabel} · ${q.topic}`,q.id)));
      [player,category,question].forEach((s,i)=>{if([...s.options].some(o=>o.value===old[i]))s.value=old[i];});
    }
    function answerLines(text){
      return (text||'Ei kirjattua vastausta').split(/\n+/).map(t=>t.trim()).filter(Boolean);
    }
    function bingoGrid(bingo){
      const squares=[...bingo.squares].sort((a,b)=>a.row-b.row||a.column-b.column);
      const candidates=[];
      for(let i=0;i<3;i++)candidates.push([i*3,i*3+1,i*3+2],[i,i+3,i+6]);
      if(bingo.diagonalsAllowed)candidates.push([0,4,8],[2,4,6]);
      const lines=candidates.filter(indices=>indices.every(i=>squares[i]?.correct===true));
      const overlay=svg('svg',{viewBox:'0 0 300 300',preserveAspectRatio:'none',class:'story-bingo-lines','aria-hidden':'true'});
      lines.forEach(indices=>{const a=indices[0],b=indices[2];overlay.append(svg('line',{x1:a%3*100+50,y1:Math.floor(a/3)*100+50,x2:b%3*100+50,y2:Math.floor(b/3)*100+50}));});
      return el('div',{},el('div',{class:'story-bingo'},squares.map(cell=>el('div',{class:`story-bingo-cell${cell.correct?' is-correct':''}`},el('span',{class:'bingo-status'},cell.correct?'✓ Oikein':'Ei osumaa'),el('span',{},cell.prediction))),overlay),
        el('p',{class:'bingo-summary'},`${bingo.numberCorrect}/9 oikein · ${lines.length} ${lines.length===1?'bingo':'bingoa'}`));
    }
    function drawCards(){
      const qs=selected.questions.filter(q=>(!category.value||category.value===q.topic)&&(!question.value||question.value===q.id));
      cards.replaceChildren(...qs.map(q=>{
        const answers=q.answers.filter(a=>!player.value||a.player===player.value);
        return el('article',{class:'story-question',id:q.id},el('div',{class:'story-question-header'},el('span',{class:'eyebrow'},q.topic),el('h2',{},q.displayText)),
          el('div',{class:'story-correct'},el('strong',{},'Oikea vastaus'),el('p',{},q.topic==='Bingo'?'Vihreät ruudut ovat oikein. Viivat näyttävät kauden sääntöjen mukaiset bingot.':answerLines(q.correctAnswer||'Katso kysymyksen pisteytys ja vastaukset.').join('\n'))),
          el('div',{class:'story-answer-grid'},answers.map(a=>el('div',{class:'story-answer',style:{'--player':playerToken(a.playerId)}},el('div',{class:'story-answer-heading'},playerLink(a.player),el('strong',{},a.points===null?'Ei pisteytetty':`${a.points} p`)),el('span',{class:'story-answer-number'},q.questionLabel),a.bingo?.validGrid?bingoGrid(a.bingo):el('div',{class:'story-answer-lines'},answerLines(a.answer).map(line=>el('p',{},line)))))),
          el('details',{class:'story-scoring'},el('summary',{},'Pisteytys'),el('p',{},q.scoring.applied),q.notes?el('p',{},q.notes):null));
      }));
      if(!qs.length)cards.append(el('p',{},'Ei hakuehtoja vastaavia vastauksia. Tyhjennä rajaukset nähdäksesi kaikki kysymykset.'));
      document.querySelector('#filter-status').textContent=`${qs.length} ${qs.length===1?'kategoria':'kategoriaa'}${player.value?' · '+player.value:''}`;
      const query=new URLSearchParams({year:String(selected.year)});if(player.value)query.set('player',player.value);if(category.value)query.set('category',category.value);if(question.value)query.set('question',question.value);history.replaceState(null,'',`${location.pathname}?${query}`);
    }
    function draw(){
      years.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.year===String(selected.year))));
      const ranks=[...selected.standings].sort((a,b)=>a.rank-b.rank),qs=[...selected.questions].sort((a,b)=>a.number-b.number);
      const series=ranks.map(p=>{let total=0;return {...p,values:[0,...qs.map(q=>{total+=q.answers.find(a=>a.playerId===p.playerId)?.points||0;return total;})]};});
      if(selected.status!=='final'||!ranks.length||!qs.some(q=>q.answers.length)){story.replaceChildren(el('h2',{},`Kausi ${selected.year}`),el('p',{},selected.status==='final'?'Ei vielä tuloksia.':'Ennustukset on julkaistu. Pisteytys odottaa kauden päättymistä.'));panel.hidden=false;filters();drawCards();return;}
      const winner=ranks[0],gap=ranks.length>1?winner.points-ranks[1].points:null;
      const best=qs.flatMap(q=>q.answers.map(a=>({q,a}))).sort((a,b)=>b.a.points-a.a.points)[0];
      const biggest=qs.flatMap(q=>q.answers.filter(a=>a.points===best.a.points).map(a=>`${a.player} (${q.topic})`));
      const headline=ranks.length===1?`${winner.player}: ${winner.points} pistettä.`:gap?`${winner.player} voitti ${gap} pisteen erolla.`:ranks.filter(p=>p.rank===1).length>1?'Jaettu ensimmäinen sija.':`${winner.player} voitti tasapisteissä.`;
      const intro=gap?'Jokainen vastaus vaikutti lopputulokseen. Katso pistekertymä ja vertaa pelaajien suorituksia.':'Kuvaaja näyttää pelaajien pistekertymän. Tasapisteissä sijoitus määräytyy kauden sääntöjen mukaan.';
      const finish=el('ol',{class:'story-finish'},ranks.map(p=>el('li',{style:{'--player':playerToken(p.playerId)}},el('span',{class:'finish-rank'},p.rank),playerLink(p.player),el('strong',{},`${p.points} p`),el('span',{class:'finish-percent'},percent(p.percent)))));
      const graph=svg('svg',{viewBox:'0 0 960 380',class:'story-chart',role:'img','aria-label':`Kauden ${selected.year} pistekertymä kysymysjärjestyksessä`});
      const max=Math.max(...series.flatMap(p=>p.values),1),top=Math.ceil(max/20)*20;
      const X=i=>55+i/qs.length*760,Y=v=>320-v/top*280;
      graph.append(svg('title',{},'Pistekertymä kysymysjärjestyksessä'),svg('desc',{},'Pelaajien pisteet lasketaan yhteen kysymys kerrallaan. Tarkat pisteet ovat kuvaajan alla olevassa vaihevalinnassa.'));
      for(let i=0;i<=4;i++){const v=top*i/4;graph.append(svg('line',{x1:55,x2:815,y1:Y(v),y2:Y(v),class:'chart-grid'}),svg('text',{x:43,y:Y(v)+4,'text-anchor':'end'},v));}
      graph.append(svg('text',{x:55,y:18},'Pisteet'));
      qs.forEach((q,i)=>graph.append(svg('text',{x:X(i+1),y:345,'text-anchor':'middle'},q.questionRange)));
      graph.append(svg('text',{x:430,y:373,'text-anchor':'middle'},'Kysymykset'));
      series.forEach((p,pi)=>{
        const line=svg('g',{style:`--series:${playerToken(p.playerId)}`});
        line.append(svg('path',{d:p.values.map((v,i)=>`${i?'L':'M'} ${X(i)} ${Y(v)}`).join(' '),class:'chart-line','stroke-dasharray':'none'}));
        p.values.forEach((v,i)=>line.append(svg('circle',{cx:X(i),cy:Y(v),r:3,class:'chart-point'},svg('title',{},`${p.player} · ${i?qs[i-1].topic:'Alku'}: ${v} p`))));
        graph.append(line);
      });
      // Separate end labels avoid overlap when players finish on equal points.
      const labels=[...series].sort((a,b)=>b.points-a.points);let last=-Infinity;
      labels.forEach(p=>{const y=Math.max(Y(p.points),last+18);last=y;graph.append(svg('line',{x1:815,y1:Y(p.points),x2:833,y2:y,stroke:playerToken(p.playerId)}),svg('text',{x:839,y:y+4,fill:playerToken(p.playerId)},`${p.player} ${p.points}`));});
      const cursor=svg('line',{x1:X(qs.length),x2:X(qs.length),y1:34,y2:320,class:'story-cursor'});graph.append(cursor);
      const stage=el('div',{class:'story-stage','aria-live':'polite'});
      const slider=el('input',{type:'range',id:'story-step',min:0,max:qs.length,value:qs.length,step:1});
      function stageUpdate(){const i=Number(slider.value);cursor.setAttribute('x1',X(i));cursor.setAttribute('x2',X(i));slider.setAttribute('aria-valuetext',i?`${qs[i-1].questionLabel}: ${qs[i-1].topic}`:'Ennen ensimmäistä kysymystä');stage.replaceChildren(el('h3',{},i?`${qs[i-1].questionLabel} · ${qs[i-1].topic}`:'Lähtötilanne'),el('div',{class:'story-stage-scores'},series.map(p=>el('span',{style:{'--player':playerToken(p.playerId)}},playerLink(p.player),el('strong',{},`${p.values[i]} p`)))));}
      slider.addEventListener('input',stageUpdate);stageUpdate();
      story.replaceChildren(el('span',{class:'eyebrow'},`KAUSI ${selected.year} · ${ranks.length} PELAAJAA`),el('h2',{class:'story-headline'},headline),el('p',{class:'story-intro'},intro),finish,
        el('section',{class:'story-chart-panel'},el('h2',{},'Näin pisteet kertyivät'),el('p',{class:'stats-note'},'Pisteet kertyvät kategorioittain kysymysjärjestyksessä, eivät kilpailukalenterin mukaan. Vaaka-akselilla näkyvät kysymysnumerot. Bingo on mukana omana kategorianaan.'),el('div',{class:'story-chart-scroll',tabindex:'0','aria-label':'Vieritettävä pistekertymäkuvaaja'},graph),el('label',{for:'story-step'},'Tutki kategoria kerrallaan'),slider,stage),
        el('aside',{class:'story-highlight'},el('span',{class:'eyebrow'},'SUURIN PISTESAALIS'),el('h3',{},`${best.a.points} pistettä yhdestä kategoriasta`),el('p',{},biggest.join(' · '))));
      panel.hidden=false;filters();drawCards();
    }
    draw();
    [player,category,question].forEach((control,i)=>{const value=params.get(['player','category','question'][i]);if([...control.options].some(o=>o.value===value))control.value=value;});drawCards();
    [player,category,question].forEach(s=>s.addEventListener('change',drawCards));
    document.querySelector('#reset-filters').addEventListener('click',()=>{player.value=category.value=question.value='';drawCards();});
  }
  function renderPlayers(model){
    const players=model.players.filter(p=>p.count>0);
    document.querySelector('.stats-hero p').textContent=`${players.length} pelaajaa, ${model.completedYears.length} päättynyttä kautta. Valitse pelaaja ja tutustu hänen ennustushistoriaansa.`;
    render('players',el('div',{class:'players-grid'},[...players].sort((a,b)=>a.name.localeCompare(b.name,'fi')).map(p=>el('a',{class:'player-card',href:url(`Players/${p.id}.html`),style:{'--player':playerToken(p.id)}},
      el('div',{class:'player-card-top'},el('span',{class:'player-monogram'},p.name[0])),el('h2',{},p.name),el('div',{class:'player-mini'},[[p.wins,'voittoa'],[p.points,'pistettä'],[p.count,'kautta']].map(([v,label])=>el('span',{},el('strong',{},v),label))),el('span',{class:'player-cta'},'Pelaajan tilastot →')))));
  }
  async function renderProfile(model){
    const p=model.players.find(p=>p.id===document.body.dataset.id);if(!p)throw new Error('Pelaajaa ei löydy');
    if(p.count===0){
      render('player-profile',el('h1',{},'Pelaajaprofiili ei vielä saatavilla'),el('p',{},'Profiili julkaistaan ensimmäisen päättyneen ennustuskauden jälkeen.'),el('a',{href:url('players.html')},'Takaisin pelaajiin'));
      return;
    }
    const archive=await app.load('prediction-archive');
    const seasons=new Map(archive.seasons.filter(s=>s.status==='final').map(s=>[s.year,s]));
    model.seasons.forEach(s=>{if(s.archive?.status==='final')seasons.set(s.year,s.archive);});
    const bestSeasons=p.history.map(h=>{
      const max=model.data.maximumPointsByYear?.[h.year]?.total || seasons.get(h.year)?.maximumPoints?.total;
      return {year:h.year,percent:max>0?h.points/max*100:h.percent};
    }).filter(h=>Number.isFinite(h.percent));
    const bestPercent=Math.max(...bestSeasons.map(h=>h.percent));
    const bestSeason=bestSeasons.length?`${bestSeasons.filter(h=>Math.abs(h.percent-bestPercent)<1e-9).map(h=>h.year).join(', ')} (${bestPercent.toLocaleString('fi-FI',{maximumFractionDigits:1})} %)`:'–';
    const categories=new Map();let bingoTotal=0,bingoComplete=true;
    for(const season of seasons.values()){
      const seasonCategories=new Map();
      for(const q of season.questions){
        const topic=q.topic.replace(/\s+20\d{2}$/, '');
        const totals=seasonCategories.get(topic)||new Map();
        for(const a of q.answers){
          if(!Number.isFinite(a.points))continue;
          const id=a.playerId||model.players.find(player=>player.name===a.player)?.id||a.player;
          if(id)totals.set(id,(totals.get(id)||0)+a.points);
        }
        seasonCategories.set(topic,totals);
        const answer=q.answers.find(a=>a.playerId===p.id || a.player===p.name);
        if(!answer)continue;
        if(q.topic==='Bingo'){
          const b=answer.bingo;
          if(!b?.validGrid){bingoComplete=false;}
          else{
            const cells=[...b.squares].sort((a,b)=>a.row-b.row||a.column-b.column);
            const lines=[];for(let i=0;i<3;i++)lines.push([i*3,i*3+1,i*3+2],[i,i+3,i+6]);
            if(b.diagonalsAllowed)lines.push([0,4,8],[2,4,6]);
            bingoTotal+=lines.filter(line=>line.every(i=>cells[i]?.correct===true)).length;
          }
        }
      }
      // Compare category totals within each season so scoring scales cannot dominate.
      for(const [topic,totals] of seasonCategories){
        if(!totals.has(p.id))continue;
        const opponents=[...totals].filter(([id])=>id!==p.id).map(([,points])=>points);
        if(!opponents.length)continue;
        const points=totals.get(p.id);
        const rate=opponents.reduce((sum,other)=>sum+(points>other?1:points===other?0.5:0),0)/opponents.length;
        const stats=categories.get(topic)||{topic,totalRate:0,seasons:0};
        stats.totalRate+=rate;stats.seasons++;
        categories.set(topic,stats);
      }
    }
    const categoryStats=[...categories.values()].map(c=>({...c,rate:c.totalRate/c.seasons}));
    const established=categoryStats.filter(c=>c.seasons>=2);
    const eligible=established.length?established:categoryStats;
    const bestRate=Math.max(...eligible.map(c=>c.rate));
    const strongest=eligible.length?eligible.filter(c=>Math.abs(c.rate-bestRate)<1e-9).map(c=>`${c.topic} · ${(c.rate*100).toLocaleString('fi-FI',{maximumFractionDigits:1})} %${c.seasons===1?' (1 kausi)':''}`).join(', '):'–';
    const color={'--player':playerToken(p.id)};
    document.title=`F1 Ennustukset - ${p.name}`;
    const years=p.history.map(r=>r.year);const subtitle=years.length?`${Math.min(...years)}–${Math.max(...years)} · Päättyneet kaudet`:'Ei päättyneitä kausia';
    const profile=el('div',{class:'profile-hero',style:color},el('span',{class:'eyebrow'},'PELAAJAPROFIILI'),el('div',{class:'profile-heading'},el('span',{class:'player-monogram'},p.name[0]),el('div',{},el('h1',{},p.name),el('p',{},subtitle))));
    const playerMetrics=metrics([['Kaudet',p.count],['Paras sijoitus',p.best===null?'–':`${p.best}.`],['Keskimääräinen sijoitus',p.count?(p.history.reduce((sum,row)=>sum+row.rank,0)/p.count).toLocaleString('fi-FI',{minimumFractionDigits:1,maximumFractionDigits:1}):'–'],['Paras kausi',bestSeason],['Voitot',p.wins],['Podiumit',p.podiums],['Pisteet',p.points],['Pisteet / vuosi',p.average],['Osuus maksimipisteistä',percent(p.overallPercent)],['Kysymysvoitot',p.questionWins],['Vahvin kategoria',strongest],['Bingot yhteensä',bingoComplete?bingoTotal:'–']],'profile-metrics',color);
    playerMetrics.children[3].classList.add('metric--text');
    playerMetrics.children[10].classList.add('metric--text');
    const history=section('Kausihistoria',scroll(makeTable(['Kausi','Sijoitus','Pisteet','Osuus maksimipisteistä','Vastaukset'],p.history.map(row=>[row.year,`${row.rank}.`,row.points,percent(row.percent),el('a',{href:resultLink(`year=${row.year}&player=${encodeURIComponent(p.name)}`)},'Katso vastaukset →')]),{},(_,i)=>i===0?{tag:'th',scope:'row'}:{}),'Kausihistoria'));
    const ongoing=Object.entries(model.data.participation||{}).filter(([y,names])=>names.includes(p.name)&&!years.includes(Number(y))).map(([year])=>el('p',{class:'stats-note'},`${year}: osallistuminen merkitty alkuperäisiin tilastoihin; lopputulosta ei vielä ole aineistossa.`));
    const links=el('div',{class:'stats-links'},el('a',{href:resultLink(`player=${encodeURIComponent(p.name)}`)},el('span',{},'ARKISTO'),el('strong',{},'Kaikki pelaajan vastaukset →')),el('a',{href:url('players.html')},el('span',{},'PELAAJAT'),el('strong',{},'Takaisin pelaajiin →')));
    render('player-profile',profile,playerMetrics,el('p',{class:'stats-note'},'Paras kausi: suurin osuus kauden maksimipisteistä. Vahvin kategoria: keskimääräinen osuus voitetuista vastustajista kategoriassa, tasapelit puolikkaina. Jokainen kausi painaa yhtä paljon. Mukana ovat vähintään kahden kauden kategoriat, jos niitä on. Prosentti kuvaa menestystä muihin nähden, ei vastausten oikeellisuutta. Bingot yhteensä: täydet rivit kauden sääntöjen mukaan.'),history,ongoing,section('Sijoitukset vuosittain',chart(model,[p],'rank')),section('Pisteet vuosittain',chart(model,[p],'points')),section('Osuus maksimipisteistä',chart(model,[p],'percent')),links);
  }
  function photoCredit(team){
    const c=team.imageCredit;if(!c)return null;
    return el('p',{class:'photo-credit'},'© ',el('a',{href:c.authorUrl},c.author),' · ',el('a',{href:c.source,title:c.title},'Wikimedia Commons'),' · ',el('a',{href:c.licenseUrl},c.license),el('span',{class:'photo-modifications'},c.modifications));
  }
  function renderTeams(data){
    render('teams',statsSources(data),el('div',{class:'team-container'},data.teams.map(team=>{
      const rows=Object.entries(team.overviewStats).map(([label,v])=>[label,v,...team.drivers.map(d=>d.careerStats?.[label])]);
      return el('div',{class:`team-row team-${team.id}`},el('div',{class:'team-img-container'},el('a',{href:url(`Teams/${team.id}.html`)},el('img',{class:'team-img',src:url(team.image),alt:team.imageAlt,loading:'lazy'}),el('h3',{class:'team-name-overlay'},team.name))),el('div',{class:'team-info'},makeTable(['',team.name,...team.drivers.map(d=>d.name)],rows,{class:'driver-stats'})));
    })));
  }
  function statsSources(data,team){
    const meta=data.statistics;if(!meta)return null;
    const sources=team?team.statSources:meta.sources;
    return el('aside',{class:'stats-card stats-provenance','aria-label':'Tilastojen lähteet ja rajaus'},
      el('p',{},el('strong',{},`Tilastot tarkistettu ${meta.checkedLabel}`),` · ${meta.throughLabel}`),
      el('p',{class:'stats-note'},meta.method),
      team?.historyNote?el('p',{class:'stats-note'},team.historyNote):null,
      el('details',{},el('summary',{},'Lähteet ja laskentatapa'),
        el('p',{class:'stats-note'},meta.detail),
        el('ul',{},(sources||[]).map(s=>el('li',{},el('a',{href:s.url},s.label))))));
  }
  function renderTeam(data){
    const team=data.teams.find(t=>t.id===document.body.dataset.id);if(!team)throw new Error('Tallia ei löydy');
    document.title=`F1 Ennustukset - ${team.name}`;
    const img=el('img',{src:url(team.image),alt:team.imageAlt,class:'team-hero-img'});img.addEventListener('error',()=>img.hidden=true);
    const hero=el('section',{class:'team-hero'},img,el('h1',{},team.name),el('p',{class:'team-years'},team.activeYears));
    const grid=el('div',{class:'team-grid'},el('section',{class:'team-card'},el('h2',{},'Moottori'),el('p',{class:'engine-chip'},team.engine),el('h2',{},'Kuljettajat'),el('ul',{class:'driver-list'},team.drivers.map(d=>el('li',{},d.profileName||d.name)))),el('section',{class:'team-card'},el('h2',{},team.achievementHeading),el('div',{class:'stat-tiles'},Object.entries(team.achievements).map(([label,value])=>el('div',{class:'stat-tile'},el('span',{class:'stat-value'},value),el('span',{class:'stat-label'},label))))));
    const history=team.history?el('section',{class:'team-card team-history'},el('h2',{},'Tallin historia'),el('div',{class:'table-scroll'},makeTable(team.history.columns,team.history.rows,{class:'achievements-table'}))):null;
    const switcher=el('div',{class:'team-switcher'},el('h2',{},'Muut tallit'),data.teams.map(t=>el('a',{href:url(`Teams/${t.id}.html`),class:t.id===team.id?'current':null,'aria-current':t.id===team.id?'page':null,style:{'--dot':teamToken(t.id)}},t.name)));
    const driverStats=el('section',{class:'team-card'},el('h2',{},'Kuljettajien uratilastot'),scroll(makeTable(['',...team.drivers.map(d=>d.name)],Object.keys(team.overviewStats).map(label=>[label,...team.drivers.map(d=>d.careerStats?.[label])]),{class:'achievements-table'},(_,i)=>i===0?{tag:'th',scope:'row'}:{})));
    render('team-profile',hero,photoCredit(team),statsSources(data,team),grid,driverStats,history,switcher);
  }
  function renderHistory(data){
    const categories=data.historicalResults;
    document.querySelector('.section-index').replaceChildren(...categories.map(cat=>el('a',{href:`#${cat.id}`},cat.title)));
    render('historical-results',
      el('p',{class:'stats-note'},'* = ei osallistunut kaikkiin kauden kilpailuihin.'),
      categories.map(cat=>el('section',{class:'season-panel',id:cat.id},
        el('h2',{},cat.title),el('p',{},cat.description),
        cat.note?el('p',{class:'stats-note'},cat.note):null,
        el('div',{class:'championship-tables'},orderByYear(cat.seasons).filter(s=>s.year<data.referenceSeason).slice(0,3).map(season=>el('div',{class:'table-wrapper'},
          el('h3',{},season.year),
          season.raceCount?el('p',{class:'stats-note'},`${season.raceCount} GP-kilpailua`):null,
          makeTable(season.columns,season.rows,{class:season.tableClass+ (cat.id==='kausitilasto-6'||cat.id==='kausitilasto-7'?' teammates-table':''),'aria-label':`${cat.title} ${season.year}`})
        ))),
        el('p',{class:'stats-note',style:{textAlign:'right'}},el('a',{href:'#top'},'Takaisin ylös ↑'))
      )));
    if(location.hash)document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  }
  try {
    if(['teams','team-profile','seasonsinfo'].includes(page)){
      const f1=await app.load('f1');
      if(page==='teams')renderTeams(f1);else if(page==='team-profile')renderTeam(f1);else renderHistory(f1);
    }else{
      const model=gameModel(await app.load('results'));
      const eyebrow=document.querySelector('.stats-hero .eyebrow');
      if(eyebrow&&model.years.length)eyebrow.textContent=`${eyebrow.textContent.split(' / ')[0]} / ${model.years[0]}–${model.years.at(-1)}`;
      if(page==='statistics')renderStatistics(model);else if(page==='results')await renderArchive(model);else if(page==='players')renderPlayers(model);else if(page==='player-profile')await renderProfile(model);
    }
  }catch(error){app.showError(error);}
})();

