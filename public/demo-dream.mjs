const templates = {
  novel: ['故事原型', '主角经历了这一段。', '留给下一段的线索'],
  essay: ['醒后随笔', '刚醒时，我记得这些。', '醒来后还在想什么'],
  film: ['电影分镜', '镜头 1｜梦境画面', '镜头 2｜下一个画面'],
};

export function draftFromTemplate(original, style) {
  const [title, opening, next] = templates[style] ?? templates.novel;
  return [title, opening + '\n' + original.trim(), next + '\n［可继续补写］'].join('\n\n');
}
