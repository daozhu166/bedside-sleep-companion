export function draftFromTemplate(original,style) {
  const story=original.trim();
  if (style==='film') {
    const pieces=story.split(/[。！？\n]+/).filter(s=>s.trim());
    return pieces.map((scene,i)=>'镜头 '+(i+1)+' · '+(i?'近景':'远景')+'\n'+scene.trim()).join('\n\n')+
      '\n\n尾镜 · 画面渐亮，传来清晨的环境声。';
  }
  if (style==='essay') return '醒来时，我还记得这样的画面。\n\n'+story+'\n\n窗外的声音慢慢近了，梦里的一切却还没有走远。';
  return '梦里的时间走得很慢。\n\n'+story+'\n\n我想回头确认那一幕，眼前的光却变了。';
}
