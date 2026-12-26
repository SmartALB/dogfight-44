'use strict';

(() => {
  const de = document.documentElement.lang === 'de';
  const search = document.querySelector('#squad-search');
  const list = document.querySelector('#squad-list');
  const count = document.querySelector('#squad-count');
  const memories = document.querySelector('.roster');
  const pilots = memories.textContent.split(' · ');
  const normalize = s => s.toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[\s._-]/g, '');
  const cards = heritageSquads.map(squad => {
    const item = document.createElement('li');
    const title = document.createElement('strong');
    title.textContent = squad.name;
    item.append(title);
    if (squad.pilots) {
      const roster = document.createElement('p');
      roster.textContent = squad.pilots;
      item.append(roster);
    }
    if (squad.source) {
      const source = document.createElement('a');
      source.href = squad.source;
      source.textContent = de ? 'Quelle' : 'Source';
      item.append(source);
    }
    list.append(item);
    return { item, text: normalize([squad.name, squad.alias, squad.pilots].join(' ')) };
  });
  function filter() {
    const query = normalize(search.value);
    const names = pilots.filter(p => normalize(p).includes(query));
    memories.textContent = names.join(' · ') || '—';
    let matches = 0;
    for (const card of cards) {
      card.item.hidden = !card.text.includes(query);
      if (!card.item.hidden) matches++;
    }
    count.textContent = de ? `${matches} Einheiten · ${names.length} persönliche Erinnerungen`
      : `${matches} units · ${names.length} remembered callsigns`;
  }
  search.addEventListener('input', filter);
  filter();
})();
