import MarkdownIt from 'markdown-it';

const markdown = new MarkdownIt({ html: false, linkify: false }).disable([
  'image',
  'link',
  'autolink',
  'reference',
]);

// Task files are often named in plain prose. Style them without changing the source.
markdown.renderer.rules.text = (tokens, index) =>
  markdown.utils
    .escapeHtml(tokens[index]?.content ?? '')
    .replace(/\b[\w-][\w./-]*\.(?:csv|jsonl?|ya?ml|txt|md|tsx?|py|js)\b/gi, '<code>$&</code>');

export const renderPrompt = (text: string) => markdown.render(text);
