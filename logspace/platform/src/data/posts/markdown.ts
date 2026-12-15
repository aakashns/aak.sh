// Only emit markup we make. Raw HTML is text, images contribute their alt text, and
// a link with an unsupported scheme keeps its label.
import { escapeAttribute, escapeHtml } from '#jsx/jsx-runtime'

const options = {
  noHtmlBlocks: true,
  noHtmlSpans: true,
  autolinks: { url: true },
  tasklists: false,
}

export function renderMarkdown(source: string, postUrl: string): string {
  // Like captions, keep line breaks in the writing. Bun passes code newlines through
  // text(), but emits paragraph and list breaks directly between text runs.
  return Bun.markdown
    .render(
      source,
      {
        text: (s) => escapeHtml(s).replaceAll('\n', '&#10;'),
        heading: (s, { level }) => `<h${level}>${s}</h${level}>`,
        paragraph: (s) => `<p>${s}</p>`,
        strong: (s) => `<strong>${s}</strong>`,
        emphasis: (s) => `<em>${s}</em>`,
        strikethrough: (s) => `<del>${s}</del>`,
        blockquote: (s) => `<blockquote>${s}</blockquote>`,
        codespan: (s) => `<code>${s}</code>`,
        code: (s) => `<pre><code>${s}</code></pre>`,
        hr: () => '<hr>',
        list: (s, { ordered, start }) =>
          ordered ? `<ol${start === 1 ? '' : ` start="${start}"`}>${s}</ol>` : `<ul>${s}</ul>`,
        listItem: (s) => `<li>${s}</li>`,
        link: (s, { href }) => {
          let url = URL.parse(href, postUrl)
          if (!url || !['http:', 'https:', 'mailto:'].includes(url.protocol)) return s
          return `<a href="${escapeAttribute(url.href)}" target="_blank" rel="noopener">${s}</a>`
        },
        table: (s) => `<table>${s}</table>`,
        thead: (s) => `<thead>${s}</thead>`,
        tbody: (s) => `<tbody>${s}</tbody>`,
        tr: (s) => `<tr>${s}</tr>`,
        th: (s) => `<th>${s}</th>`,
        td: (s) => `<td>${s}</td>`,
      },
      options,
    )
    .replaceAll('\n', '<br>')
}

// Plain text for the post title, metadata and email.
export function markdownText(source: string): string {
  let block = (s: string) => s + '\n'
  return Bun.markdown
    .render(
      source,
      {
        heading: block,
        paragraph: block,
        listItem: block,
        tr: block,
        th: (s) => s + ' ',
        td: (s) => s + ' ',
      },
      options,
    )
    .trim()
}

export function hasMarkdownTitle(source: string): boolean {
  if (!source.startsWith('# ')) return false
  // A reference definition later in the post can change the first heading's visible text.
  let title: string | undefined
  Bun.markdown.render(
    source,
    {
      heading: (text) => {
        title ??= text.trim()
      },
    },
    options,
  )
  return !!title
}
