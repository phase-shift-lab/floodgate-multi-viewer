import { useLayoutEffect, useRef } from 'react';

/** Size every panel from the same board/hand geometry and actual controls. */
export function useBoardFit() {
  const ref = useRef<HTMLElement>(null);
  const fitNow = useRef<(() => void) | undefined>(undefined);
  useLayoutEffect(() => {
    const root=ref.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    if(root.classList.contains('integrated-panel')){
      let pending=0;
      const fitIntegrated=()=>{
        const wrap=root.querySelector<HTMLElement>('.workspace-board > .board-wrap'),stack=wrap?.querySelector<HTMLElement>('.board-stack');
        const column=root.querySelector<HTMLElement>('.workspace-board');
        if(!wrap||!stack||!column||!wrap.clientHeight||!wrap.clientWidth)return;
        const {paddingLeft,paddingRight}=getComputedStyle(wrap);
        const innerWidth=wrap.clientWidth-parseFloat(paddingLeft)-parseFloat(paddingRight);
        let low=40,high=Math.min(800,Math.floor(innerWidth)),best=40;
        for(let pass=0;pass<12;pass++){
          const middle=Math.floor((low+high)/2);root.style.setProperty('--unified-board-size',middle+'px');
          if(stack.getBoundingClientRect().height<=wrap.clientHeight-2){best=middle;low=middle+1;}else high=middle-1;
          if(low>high)break;
        }
        root.style.setProperty('--unified-board-size',best+'px');
        const board=stack.querySelector<HTMLElement>('.shogi-board');if(board){const rect=board.getBoundingClientRect();root.style.setProperty('--control-width',rect.width+'px');root.style.setProperty('--control-offset',(rect.left-column.getBoundingClientRect().left)+'px');}
      };
      const schedule=()=>{cancelAnimationFrame(pending);pending=requestAnimationFrame(fitIntegrated);};
      const observer=new ResizeObserver(schedule);observer.observe(root);const board=root.querySelector('.workspace-board');if(board)observer.observe(board);
      const chartSlot = root.querySelector('.board-chart-slot');
      if (chartSlot) observer.observe(chartSlot);
      window.addEventListener('resize',schedule);fitNow.current=fitIntegrated;schedule();
      return()=>{fitNow.current=undefined;observer.disconnect();cancelAnimationFrame(pending);window.removeEventListener('resize',schedule);};
    }
    let frame=0;
    const fit=() => {
      if (root.querySelector(':scope > dialog[open]')) return;
      const grid=root.parentElement;
      const wrap=root.querySelector<HTMLElement>(':scope > .board-wrap');
      const stack=wrap?.querySelector<HTMLElement>('.board-stack');
      if (!grid || !wrap || !stack || !root.getClientRects().length || !grid.clientWidth) return;
      const gridStyle=getComputedStyle(grid);
      const columns=gridStyle.gridTemplateColumns.split(' ').filter(Boolean);
      const columnWidth=parseFloat(columns[0]) || grid.clientWidth;
      const rows=Math.ceil(grid.children.length/Math.max(1,columns.length));
      const available=(innerHeight-grid.getBoundingClientRect().top-window.scrollY-4)/rows;
      const chrome=[...root.children].filter(el => el !== wrap && el.tagName !== 'DIALOG' && !['fixed','absolute'].includes(getComputedStyle(el).position))
        .reduce((total,el) => total+el.getBoundingClientRect().height,0);
      const stackBox=stack.getBoundingClientRect();
      const ratio=stackBox.height/Math.max(1,stackBox.width);
      const wrapStyle=getComputedStyle(wrap), rootStyle=getComputedStyle(root);
      const spacing=parseFloat(wrapStyle.paddingTop)+parseFloat(wrapStyle.paddingBottom)+parseFloat(rootStyle.borderTopWidth)+parseFloat(rootStyle.borderBottomWidth);
      const min=rows>1 ? 60 : innerHeight<600 ? 240 : 260;
      const width=Math.max(min,Math.min(600,columnWidth-32,(available-chrome-spacing)/Math.max(1.2,ratio)));
      const size=Math.floor(Math.min(width,columnWidth-32))+'px';
      if (root.style.getPropertyValue('--unified-board-size') !== size) root.style.setProperty('--unified-board-size',size);
      return {available,max:Math.floor(Math.min(600,columnWidth-32))};
    };
    const stabilize=() => {
      let bounds:ReturnType<typeof fit>;
      for (let pass=0; pass<12; pass++) {
        const before=root.style.getPropertyValue('--unified-board-size');
        bounds=fit();
        if (root.style.getPropertyValue('--unified-board-size') === before) break;
      }
      if(!bounds)return;
      // Ratio iteration can stop one pixel short because labels have fixed
      // heights. Resolve that rounding against actual geometry in both modes.
      for(let pass=0;pass<3;pass++){
        const size=parseFloat(root.style.getPropertyValue('--unified-board-size'));
        if(size>=bounds.max)break;
        root.style.setProperty('--unified-board-size',(size+1)+'px');
        const style=getComputedStyle(root);
        const height=[...root.children].filter(el=>el.tagName!=='DIALOG'&&!['absolute','fixed'].includes(getComputedStyle(el).position)).reduce((sum,el)=>sum+el.getBoundingClientRect().height,0)+parseFloat(style.borderTopWidth)+parseFloat(style.borderBottomWidth);
        if(height>bounds.available){root.style.setProperty('--unified-board-size',size+'px');break;}
      }
    };
    fitNow.current=stabilize;
    const schedule=() => { cancelAnimationFrame(frame); frame=requestAnimationFrame(stabilize); };
    const observer=new ResizeObserver(schedule);
    const modalObserver=new MutationObserver(schedule);
    modalObserver.observe(root,{subtree:true,attributes:true,attributeFilter:['open']});
    observer.observe(root); if (root.parentElement) observer.observe(root.parentElement);
    for (const child of root.children) if (child.tagName !== 'DIALOG') observer.observe(child);
    window.addEventListener('resize',schedule);
    return () => { fitNow.current=undefined; observer.disconnect(); modalObserver.disconnect(); cancelAnimationFrame(frame); window.removeEventListener('resize',schedule); };
  },[]);
  // Count/expanded/controller changes reuse this surface. Fit their new chrome
  // before painting, rather than waiting for ResizeObserver's next animation frame.
  useLayoutEffect(() => { fitNow.current?.(); });
  return ref;
}
