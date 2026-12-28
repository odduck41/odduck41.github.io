const sectionURL = new URL('../writing/', import.meta.url);
const list = document.querySelector('#articles');
const error = document.querySelector('#load-error');
async function loadArticle(path) {
  const url = new URL('../' + path.split('/').map(encodeURIComponent).join('/'), sectionURL);
  const response = await fetch(url);
  if (!response.ok) throw new Error(response.statusText);
  const html = new DOMParser().parseFromString(await response.text(), 'text/html');
  const link = document.createElement('a');
  link.textContent = html.title.trim() || path.split('/').pop().slice(0, -5);
  link.href = url.href;
  const row = document.createElement('li');
  row.append(link);
  return { row, folders: path.split('/').slice(1, -1) };
}

const groups = new Map();
function articleList(folders) {
  let parent = list;
  let path = '';
  for (const name of folders) {
    path += '/' + name;
    if (!groups.has(path)) {
      const row = document.createElement('li');
      const details = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = name.replace(/[-_]+/g, ' ').replace(/(^|\s)\p{Ll}/gu, letter => letter.toUpperCase());
      const children = document.createElement('ul');
      details.append(summary, children);
      row.append(details);
      parent.append(row);
      groups.set(path, children);
    }
    parent = groups.get(path);
  }
  return parent;
}
try {
  // GitHub Pages builds the catalog. Plain static servers use the JSON manifest.
  let response = await fetch(new URL('discovered.json',sectionURL));
  if (response.status === 404) response = await fetch(new URL('files.json',sectionURL));
  if (!response.ok) throw new Error(response.statusText);
  const files = await response.json();
  const articles = await Promise.allSettled(files.map(loadArticle));
  for (const article of articles) {
    if (article.status === 'fulfilled') {
      const { row, folders } = article.value;
      articleList(folders).append(row);
    } else error.hidden = false;
  }
} catch {
  error.hidden = false;
}
