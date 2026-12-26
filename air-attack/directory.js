'use strict';

(() => {
  const de = document.documentElement.lang === 'de';
  const search = document.querySelector('#squad-search');
  const list = document.querySelector('#squad-list');
  const count = document.querySelector('#squad-count');
  const normalize = s => s.toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[\s._-]/g, '');
  const cards = Array.from(list.children, item => ({
    item,
    text: normalize([
      item.querySelector('strong')?.textContent,
      item.dataset.alias
    ].join(' '))
  }));
  function filter() {
    const query = normalize(search.value);
    let matches = 0;
    for (const card of cards) {
      card.item.hidden = !card.text.includes(query);
      if (!card.item.hidden) matches++;
    }
    count.textContent = de ? `${matches} von ${cards.length} Einheiten` : `${matches} of ${cards.length} units`;
  }
  search.addEventListener('input', filter);
  filter();
})();
