// Searches use the same exported data on Pages and the local server.
window.Marrow = (() => {
  const root = window.BIBLEMARROW_ROOT;
  const cache = new Map();
  function data(file) {
    if (!cache.has(file)) {
      const request = fetch(root + 'data/' + file).then(async response => {
        if (!response.ok) throw Error(file);
        if (!file.endsWith('.gz')) return response.json();
        const bytes = new Uint8Array(await response.arrayBuffer());
        if (bytes[0] !== 31) return JSON.parse(new TextDecoder().decode(bytes));
        return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).json();
      }).catch(error => { cache.delete(file); throw error; });
      cache.set(file, request);
      // Limit retained commentary text on long sessions.
      if (file.endsWith('-notes.gz')) {
        const notes = [...cache.keys()].filter(key => key.endsWith('-notes.gz'));
        if (notes.length > 5) cache.delete(notes[0]);
      }
    }
    return cache.get(file);
  }

  function get(key, fallback) {
    try { return JSON.parse(localStorage.getItem('bm.' + key)) ?? fallback; }
    catch { return fallback; }
  }
  function put(key, value) {
    try { localStorage.setItem('bm.' + key, JSON.stringify(value)); return true; }
    catch { return false; }
  }
  const slug = book => book.url.split('/')[0];
  const href = (book, address) => {
    const [chapter, verse] = address.split(':');
    return book.url.replace(/\/1\/$/, '/' + chapter + '/') + '#v' + verse;
  };
  const books = async () => (await data('search-index.json')).filter(x => x.kind === 'book');
  const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  async function dictionary(query, lang = 'all', limit = 24) {
    const dict = await data('dictionary.gz');
    const q = fold(query);
    const found = [];
    for (const [code, [language, lemma, translit, def, gloss, derivation]] of Object.entries(dict)) {
      if (lang !== 'all' && lang !== language) continue;
      const exact = code === q.toUpperCase();
      if (/^[gh]\d+$/.test(q) && !exact) continue;
      const word = fold(lemma + ' ' + translit);
      if (!exact && !word.includes(q) && !fold(def + ' ' + gloss).includes(q)) continue;
      found.push({ code, language, lemma, translit, def, gloss, derivation,
        rank: exact || [fold(lemma), fold(translit)].includes(q) ? 0 : word.includes(q) ? 1 : 2 });
      if (exact) break;
    }
    return found.sort((a,b) => a.rank - b.rank).slice(0,limit);
  }

  function filters(input, results, refresh) {
    const bar = document.createElement('div');
    bar.className = 'search-scope';
    bar.innerHTML = '<select aria-label="Search in"><option value="verse">Scripture</option><option value="notes">Commentary</option><option value="lexicon">Lexicon</option><option value="original">Original text</option></select><select aria-label="Limit to book"><option value="">All books</option></select><select aria-label="Commentator" hidden><option value="">All authors</option></select>';
    const box = input.closest('.finder-box');
    (box || input.closest('.search-modal-bar')).after(bar);
    if (box && results.parentElement !== box.parentElement) box.parentElement.append(results);
    const [scope, book, author] = bar.children;
    bar.onchange = () => {
      book.hidden = scope.value === 'lexicon';
      author.hidden = scope.value !== 'notes';
      input.placeholder = scope.value === 'notes' ? 'Search commentary · use quotes for a phrase' :
        scope.value === 'lexicon' ? 'Word, gloss or Strong’s number' :
        scope.value === 'original' ? 'Greek, Hebrew or Aramaic' : 'Passage, word or “exact phrase”';
      refresh();
    };
    Promise.all([books(),data('authors.json')]).then(([library,authors]) => {
      for (const b of library) book.add(new Option(b.title,slug(b)));
      for (const a of authors.filter(a => a.license === 'public_domain')) author.add(new Option(a.name,a.id));
    }).catch(() => {});
    const recent = document.createElement('datalist');
    recent.id = input.id + '-recent';
    input.after(recent);
    input.setAttribute('list', recent.id);
    input.addEventListener('focus', () => {
      recent.replaceChildren(...get('recent', []).map(q => new Option(q,q)));
    });
    results.addEventListener('click', e => {
      if (!e.target.closest('a')) return;
      const q = input.value.trim();
      put('recent', [q,...get('recent',[]).filter(s => s !== q)].slice(0,8));
    });
    return {scope,book,author};
  }

  async function search(query, version, controls, parse, current) {
    const scope = controls.scope.value;
    const q = query.toLowerCase().replace(/[“”]/g,'"');
    const terms = (q.match(/"[^"]+"|[^\s"]+/g) || []).map(t => t.replaceAll('"',''));
    if (!terms.length) return [];
    const catalog = await books();
    const passage = parse(q,catalog);
    if (scope === 'lexicon' || /^[gh]\d+$/.test(q)) {
      return (await dictionary(q)).map(x => ({kind:'lexicon',title:x.lemma + ' · ' + x.code,
        subtitle:x.language + ' · ' + x.translit, snippet:x.def || x.gloss,url:'lexicon/#'+x.code}));
    }
    const library = catalog.filter(b => (!controls.book.value || slug(b) === controls.book.value)
      && (!passage || b.title.toLowerCase() === passage.book));
    const notes = scope === 'notes';
    const authors = notes ? await data('authors.json') : [];
    const matches = !passage && scope === 'verse' ? library.filter(b => b.title.toLowerCase().startsWith(q)).slice(0,3) : [];
    const suffix = scope === 'verse' ? version + '.json' : scope === 'notes' ? 'notes.gz' : scope + '.json';
    for (let i=0; i<library.length && matches.length<24; i+=4) {
      if (!current()) return [];
      const group = library.slice(i,i+4);
      const batches = await Promise.all(group.map(b => data(slug(b)+'-'+suffix)));
      for (const [j,rows] of batches.entries()) {
        const b = group[j];
        for (const row of rows) {
          const address = row[0], text = row.at(-1);
          if (notes && controls.author.value && row[1] !== controls.author.value) continue;
          let offset = 0;
          if (passage) {
            const [chapter,verse] = address.split(':').map(Number);
            if (chapter !== passage.chapter || verse < passage.start || verse > passage.end) continue;
          } else {
            const hay = text.toLowerCase();
            if (!terms.every(t => hay.includes(t))) continue;
            offset = Math.max(0,hay.indexOf(terms[0])-52);
          }
          let url = href(b,address);
          if (notes) url = url.split('#')[0]+'#'+slug(b)+'-'+address.replace(':','-')+'-'+row[1];
          matches.push({kind:notes?'commentary':'verse', title:b.title+' '+address,
            subtitle:notes ? authors.find(a => a.id === row[1])?.name || row[1] : scope === 'original' ? 'Original text' : 'Scripture',
            snippet:(offset?'…':'') + text.slice(offset,offset+220) + (text.length>offset+220?'…':''),
            url,lang:version});
          if (matches.length >= 24) return matches;
        }
      }
    }
    return matches;
  }
  const SCRIPT_RE = /([\u0590-\u05FF]+(?:[\s\u05BE-]+[\u0590-\u05FF]+)*|[\u0370-\u03FF\u1F00-\u1FFF][\u0300-\u036F\u0370-\u03FF\u1F00-\u1FFF]*(?:[\s'’-]+[\u0370-\u03FF\u1F00-\u1FFF][\u0300-\u036F\u0370-\u03FF\u1F00-\u1FFF]*)*)/g;
  const SCRIPT_OR_STRONGS_RE = /([GH]\d+|[\u0590-\u05FF]+(?:[\s\u05BE-]+[\u0590-\u05FF]+)*|[\u0370-\u03FF\u1F00-\u1FFF][\u0300-\u036F\u0370-\u03FF\u1F00-\u1FFF]*(?:[\s'’-]+[\u0370-\u03FF\u1F00-\u1FFF][\u0300-\u036F\u0370-\u03FF\u1F00-\u1FFF]*)*)/g;

  function scriptNodes(text, { linkStrongs = false } = {}) {
    const frag = document.createDocumentFragment();
    if (!text) return frag;
    const re = linkStrongs ? SCRIPT_OR_STRONGS_RE : SCRIPT_RE;
    for (const part of String(text).split(re)) {
      if (!part) continue;
      if (linkStrongs && /^[GH]\d+$/.test(part)) {
        const a = document.createElement('a');
        a.className = 'lex-strongs-ref';
        a.href = '#' + part;
        a.textContent = part;
        frag.append(a);
      } else if (/[\u0590-\u05FF]/.test(part)) {
        const span = document.createElement('span');
        span.className = 'script-he';
        span.lang = 'he';
        span.dir = 'rtl';
        span.textContent = part;
        frag.append(span);
      } else if (/[\u0370-\u03FF\u1F00-\u1FFF]/.test(part)) {
        const span = document.createElement('span');
        span.className = 'script-grc';
        span.lang = 'grc';
        span.textContent = part;
        frag.append(span);
      } else {
        frag.append(part);
      }
    }
    return frag;
  }

  return {data,get,put,books,slug,href,dictionary,filters,search,scriptNodes};
})();
