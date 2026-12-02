/* Fold long posts only at a complete sentence, preserving rich text nodes. */
(function(){
 const limit=1000,minPreview=650,minTail=180,internal=new WeakSet(),resizeObserver=typeof ResizeObserver==='function'?new ResizeObserver(entries=>entries.forEach(({target,contentRect})=>{if(contentRect.width>0&&!target.dataset.collapseReady)setup(target)})):null;
 function textNodes(el){let nodes=[],walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),n;while((n=walker.nextNode()))nodes.push(n);return nodes}
 function point(nodes,offset,el){let left=offset;for(const node of nodes){if(left<=node.data.length)return [node,left];left-=node.data.length}let last=nodes[nodes.length-1];return last?[last,last.data.length]:[el,0]}
 function textRange(el,nodes,start,end){let range=document.createRange(),a=point(nodes,start,el),b=point(nodes,end,el);range.setStart(a[0],a[1]);range.setEnd(b[0],b[1]);return range}
 function visibleLines(el,nodes,start,end){if(end<=start)return 0;let rects;try{rects=textRange(el,nodes,start,end).getClientRects()}catch{return 0}let tops=[];for(const r of rects){if(r.width<.5||r.height<.5)continue;let top=Math.round(r.top);if(!tops.some(x=>Math.abs(x-top)<=1))tops.push(top)}return tops.length}
 function paragraphEnds(text){let out=[],re=/\n(?:[\t ]*\n)+/g,m;while((m=re.exec(text)))out.push(m.index+m[0].length);return out}
 function sentenceEnds(text){let out=[],re=/[.!?…]+[»"’”')\]]*(?=\s|$)/g,m;while((m=re.exec(text)))out.push(m.index+m[0].length);return out}
 function chooseEnd(el,nodes,text){let fullLines=visibleLines(el,nodes,0,text.length);if(fullLines<4)return null;let ends=sentenceEnds(text),paragraphs=paragraphEnds(text);if(!ends.length)ends=paragraphs;else ends=[...new Set([...ends,...paragraphs])].sort((a,b)=>a-b);
  let valid=end=>end>=minPreview&&text.length-end>=minTail&&visibleLines(el,nodes,0,end)>=4&&visibleLines(el,nodes,end,text.length)>=4;
  return ends.find(end=>end>=limit&&valid(end))||ends.filter(end=>end>=minPreview&&end<limit&&valid(end)).at(-1)||null
 }
 function setup(el,force=false){
  if(internal.has(el))return;
  if(!force&&el.dataset.collapseReady)return;
  internal.add(el);
  if(force){el.removeAttribute('data-collapse-ready');el.nextElementSibling?.matches('.post-read-more')&&el.nextElementSibling.remove()}
  if(!el.getClientRects().length){setTimeout(()=>internal.delete(el),0);return}
  const text=el.textContent||'';if(text.length<=limit){el.dataset.collapseReady='1';setTimeout(()=>internal.delete(el),0);return}
  const nodes=textNodes(el),end=chooseEnd(el,nodes,text);if(!end){el.dataset.collapseReady='1';setTimeout(()=>internal.delete(el),0);return}
  const range=textRange(el,nodes,end,text.length),tail=document.createElement('span');tail.className='post-text-tail';tail.hidden=true;tail.append(range.extractContents());
  const ellipsis=document.createElement('span');ellipsis.className='post-text-ellipsis';ellipsis.setAttribute('aria-hidden','true');ellipsis.textContent=' …';el.append(ellipsis,tail);
  const button=document.createElement('button');button.type='button';button.className='post-read-more';button.textContent='Читати далі';button.setAttribute('aria-expanded','false');button.onclick=()=>{tail.hidden=!tail.hidden;ellipsis.hidden=!tail.hidden;button.textContent=tail.hidden?'Читати далі':'Згорнути';button.setAttribute('aria-expanded',String(!tail.hidden))};el.dataset.collapseReady='1';el.after(button);setTimeout(()=>internal.delete(el),0)
 }
 function scan(root){if(root.nodeType!==1)return;if(root.matches('.social-post-text')){resizeObserver?.observe(root);setup(root)}root.querySelectorAll('.social-post-text').forEach(el=>{resizeObserver?.observe(el);setup(el)})}
 document.addEventListener('DOMContentLoaded',()=>{scan(document.body);new MutationObserver(records=>{let changed=new Set();for(const record of records){let target=record.target.nodeType===1?record.target:record.target.parentElement;let body=target?.closest?.('.social-post-text');if(body){if(!internal.has(body))changed.add(body);continue}for(const node of record.addedNodes)scan(node)}changed.forEach(el=>setup(el,true))}).observe(document.body,{childList:true,subtree:true})});
})();
