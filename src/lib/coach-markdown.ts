type CoachMarkdownBlock =
  | { kind: 'text'; text: string }
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'list'; ordered: boolean; start: number; items: string[] }
  | { kind: 'table'; header: string[]; rows: string[][] };

const heading = /^ {0,3}(#{1,6})[ \t]+(.+)$/;
const listItem = /^ {0,3}(?:([-+*])|(\d+)[.)])[ \t]+(.+)$/;
function tableCells(line: string) {
  const cells = [''];
  const content = line.trim().replace(/^\|/, '');
  let trailingSeparator = false;
  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    trailingSeparator = char === '|';
    if (char === '\\' && (content[i + 1] === '|' || content[i + 1] === '\\')) {
      cells[cells.length - 1] += content[++i];
    } else if (trailingSeparator) {
      cells.push('');
    } else {
      cells[cells.length - 1] += char;
    }
  }
  if (trailingSeparator) cells.pop();
  return cells.map((cell) => cell.trim());
}

export function parseCoachMarkdown(text: string): CoachMarkdownBlock[] {
  const lines = text.split(/\r?\n/);
  const blocks: CoachMarkdownBlock[] = [];
  for (let i = 0; i < lines.length;) {
    const line = lines[i++];
    const title = line.match(heading);
    if (title) {
      blocks.push({ kind: 'heading', level: title[1].length, text: title[2] });
      continue;
    }
    const item = line.match(listItem);
    if (item) {
      const ordered = item[2] !== undefined;
      const items = [item[3]];
      while (i < lines.length) {
        const next = lines[i].match(listItem);
        if (!next || (next[2] !== undefined) !== ordered) break;
        items.push(next[3]);
        i++;
      }
      blocks.push({ kind: 'list', ordered, start: Number(item[2] ?? 1), items });
      continue;
    }
    const next = lines[i] ?? '';
    if (line.includes('|') && next.includes('|')) {
      const header = tableCells(line);
      const delimiter = tableCells(next);
      if (header.length === delimiter.length && delimiter.every((cell) => /^:?-{3,}:?$/.test(cell))) {
        const rows = [];
        i++;
        while (i < lines.length && lines[i].trimStart().startsWith('|')) {
          const cells = tableCells(lines[i++]);
          rows.push(header.map((_, column) => cells[column] ?? ''));
        }
        blocks.push({ kind: 'table', header, rows });
        continue;
      }
    }
    const previous = blocks.at(-1);
    if (previous?.kind === 'text') previous.text += '\n' + line;
    else blocks.push({ kind: 'text', text: line });
  }
  return blocks.filter((block) => block.kind !== 'text' || block.text.trim());
}
