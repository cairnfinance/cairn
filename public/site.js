import { assets, samples, setWeight, toggleAsset, previewAmount } from './examples.js';

const $ = selector => document.querySelector(selector);
const all = selector => document.querySelectorAll(selector);

function practice() {
  const select = $('#basket');
  const field = $('#amount');
  const ring = $('.ring');
  const summary = $('.explanation');
  const preset = () => samples[select.value];
  const initialMix = samples.summit.mix;
  let mode = 'invest';
  let draft = initialMix;
  let copy = initialMix;
  let startMix;
  const current = () => mode === 'create' ? draft : mode === 'copy' ? copy : preset().mix;
  const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const counts = new Intl.NumberFormat('en-US', { maximumFractionDigits: 4 });
  const colors = { apple:'#e4eeff', gold:'#8faefc', bitcoin:'#527af0', xlm:'#c4a5ff', usdc:'#73e7ef' };
  const icon = id => '<svg aria-hidden="true"><use href="#' + id + '"/></svg>';

  for (const [id, { name }] of Object.entries(samples)) select.add(new Option(name, id));

  function draw() {
    const mix = current();
    const model = preset();
    const invest = mode === 'invest';
    const result = invest ? previewAmount(model, field.value) : null;
    const valid = !invest || !!result;
    const ids = Object.keys(mix);
    let start = 0;
    const slices = ids.map(id => {
      const end = start + mix[id];
      const gradient = colors[id] + ' ' + start + '% ' + (end - .56) + '%, #172f5b ' + (end - .56) + '% ' + end + '%';
      start = end;
      return gradient;
    });
    ring.style.background = 'conic-gradient(' + slices.join(',') + ')';
    $('#mix-title').textContent = mode === 'create' ? 'My basket' : mode === 'copy' ? 'My copy of ' + model.name : model.name;
    $('.ring b').textContent = invest ? result ? counts.format(result.shares) : '—' : '100%';
    ring.classList.toggle('compact', $('.ring b').textContent.length > 4);
    $('.ring span').textContent = invest ? (result?.shares === 1 ? 'share' : 'shares') : ids.length + ' assets';
    $('.mobile-count').textContent = result ? counts.format(result.shares) +
      (result.shares === 1 ? ' share' : ' shares') + ' × ' + dollars.format(model.price) : '';
    const list = $('.holdings');
    list.replaceChildren();
    list.classList.toggle('wide', !!result && result.total >= 1000);
    if (mode === 'copy') {
      const header = document.createElement('div');
      header.className = 'compare';
      header.innerHTML = '<span>Asset</span><span>Original</span><span>My copy</span>';
      list.append(header);
    }
    for (const id of ids) {
      const row = document.createElement('div');
      row.className = 'holding';
      const right = invest ? result ? dollars.format(result.amounts[id]) : '—' : mix[id] + '%';
      const left = mode === 'copy' ? model.mix[id] + '%' : mode === 'create' ? '' : mix[id] + '%';
      row.innerHTML = '<span><i style="background:' + colors[id] + '"></i>' + assets[id].name +
        '</span><span>' + left + '</span><b>' + right + '</b>';
      list.append(row);
    }
    $('#amount-error').hidden = valid;
    field.setAttribute('aria-invalid', String(!valid));
    all('.quick button').forEach(button => button.setAttribute('aria-pressed', String(result?.total === Number(button.value))));
    if (mode === 'create') {
      summary.textContent = 'This is a plan for how to split a basket. At ' + mix[ids[0]] + '%, ' +
        assets[ids[0]].name + ' would account for $' + mix[ids[0]] + ' of every $100. No money has been added.';
    } else if (mode === 'copy') {
      const changed = ids.find(id => mix[id] !== model.mix[id]);
      summary.textContent = changed
        ? 'You changed ' + assets[changed].name + ' from ' + model.mix[changed] + '% to ' + mix[changed] + '%. The original is unchanged. Your copy holds no assets.'
        : 'Your copy starts with the same percentages and no assets. Move a slider to change your copy while the original stays the same.';
    } else if (result) {
      const { shares } = result;
      const units = counts.format(shares) + (shares === 1 ? ' share' : ' shares');
      summary.textContent = 'At ' + dollars.format(model.price) + ' per example share, ' + dollars.format(result.total) + ' would buy ' + units + '. ' +
        (select.value === 'everyday'
          ? 'You could redeem ' + units + ' for ' + counts.format(shares) + ' XLM and ' + counts.format(shares / 2) + ' USDC.'
          : 'Each share represents a piece of all ' + ids.length + ' assets.');
    } else {
      summary.textContent = 'Enter an amount to see the number of shares and how the money would be split.';
    }
  }

  function updateSliders() {
    const mix = current();
    for (const range of all('.sliders input')) {
      const amount = mix[range.dataset.id];
      range.value = amount;
      range.style.setProperty('--value', (amount - 1) / (range.max - 1) * 100 + '%');
      range.setAttribute('aria-valuetext', amount + '%');
      range.nextElementSibling.textContent = amount + '%';
    }
    draw();
  }

  function editor() {
    const mix = current();
    const number = Object.keys(mix).length;
    for (const input of all('.pick-list input')) {
      input.checked = Object.hasOwn(mix, input.value);
      input.disabled = input.checked && number === 2;
    }
    $('.sliders').innerHTML = Object.keys(mix).map(id =>
      '<label><span>' + icon(id) + assets[id].name + '</span>' +
      '<input type="range" min="1" max="' + (101 - number) + '" data-id="' + id + '" aria-label="' +
      assets[id].name + ' percentage"><b aria-hidden="true"></b></label>').join('');
    startMix = mix;
    updateSliders();
  }

  $('.pick-list').innerHTML = Object.entries(assets).map(([id, item]) =>
    '<label><input type="checkbox" value="' + id + '"><span>' + icon(id) + item.name + '</span></label>').join('');
  $('.pick-list').addEventListener('change', event => {
    draft = toggleAsset(draft, event.target.value);
    editor();
  });
  $('.sliders').addEventListener('input', event => {
    const range = event.target;
    const next = setWeight(startMix, range.dataset.id, range.valueAsNumber);
    if (mode === 'create') draft = next;
    else copy = next;
    updateSliders();
  });
  $('.sliders').addEventListener('change', () => { startMix = current(); });

  function render() {
    $('.mode-intro').textContent = {
      invest: 'Change the amount to see what you’d own. No wallet needed. Nothing is saved or spent.',
      copy: 'Choose a basket and adjust your copy. Compare both mixes side by side. Nothing is saved or spent.',
      create: 'Choose assets and set a percentage for each. Your example stays on this page. No money moves.'
    }[mode];
    all('.modes button').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
    all('[data-tools]').forEach(panel => { panel.hidden = panel.dataset.tools !== mode; });
    $('[data-presets]').hidden = mode === 'create';
    $('[data-editor]').hidden = mode === 'invest';
    if (mode !== 'invest') editor();
    else draw();
  }
  select.addEventListener('change', () => {
    copy = preset().mix;
    render();
  });
  $('.reset').addEventListener('click', () => {
    if (mode === 'create') draft = initialMix;
    else copy = preset().mix;
    editor();
  });
  field.addEventListener('input', draw);
  all('.quick button').forEach(button => button.addEventListener('click', () => {
    field.value = button.value;
    draw();
  }));
  all('[data-mode]').forEach(button => button.addEventListener('click', () => {
    mode = button.dataset.mode;
    if (button.dataset.amount) {
      select.value = 'summit';
      field.value = button.dataset.amount;
      copy = preset().mix;
    }
    render();
    if (button.matches('a')) $('.modes [aria-pressed="true"]').focus({ preventScroll: true });
  }));
  render();
  $('[data-demo]').hidden = false;
  $('[data-static]').hidden = true;
}

practice();
