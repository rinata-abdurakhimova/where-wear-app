import { documentText, isShippingLabel } from './delivery-evidence.js';

const materialLabel = /^(?:materials?|fabric|composition|склад|матеріал|materialzusammensetzung|skład)(?:\s|$|:)/iu;
const sizeLabel = /^(?:sizes?|available sizes|розмір(?:и)?|größen?|rozmiary?)(?:\s|$|:)/iu;
const sizeGuide = /size (?:chart|guide)|таблиц\p{L}* розмір|розмірн\p{L}* сітк|заміри|größentabelle|tabela rozmiarów/iu;
const productDetailsLabel = /^(?:product (?:details|description|specifications)|description|характеристики|опис(?:\s+продукту)?|produktdetails|opis produktu)(?:\s|$|:)/iu;

function panelType(label) {
  if (isShippingLabel(label)) return 'delivery';
  if (sizeGuide.test(label)) return null;
  if (sizeLabel.test(label)) return 'sizes';
  if (materialLabel.test(label)) return 'material';
  return productDetailsLabel.test(label) ? 'details' : null;
}

export function readProductPanels($) {
  const elementsById = new Map($('[id]').toArray().map((element) => [$(element).attr('id'), element]));
  const panelsByLabel = new Map($('[role="tabpanel"][aria-labelledby]').toArray()
    .map((element) => [$(element).attr('aria-labelledby'), element]));
  const disclosurePanel = '.tab-pane,.collapse,.accordion-content,[role="tabpanel"],[hidden]';
  const panels = { delivery: [], sizes: [], material: [], details: [] };
  const seen = new Set();
  const controls = $('summary, button, [role="button"], [role="tab"], a[href^="#"], [data-target], [data-bs-target]');
  for (const element of controls.toArray()) {
    const control = $(element);
    if (control.closest('header,footer,.related,.upsells').length) continue;
    const label = (control.attr('aria-label') || control.text()).trim().replace(/\s+/g, ' ');
    if (!label || label.length > 90) continue;
    const type = panelType(label);
    if (!type) continue;

    const reference = control.attr('aria-controls') || control.attr('data-bs-target') ||
      control.attr('data-target') || control.attr('href');
    const target = (reference && elementsById.get(reference.replace(/^#/, ''))) ?? panelsByLabel.get(control.attr('id'));
    const disclosure = control.is('summary') ? control.parent('details') : $([]);
    const siblings = control.next(disclosurePanel);
    const sibling = siblings.length ? siblings : control.parent('h2,h3,h4,h5,h6').next(disclosurePanel);
    const panel = target ? $(target) : disclosure.length ? disclosure : sibling;
    if (!panel.length || seen.has(panel[0]) || panel.closest('header,footer').length) continue;
    seen.add(panel[0]);
    const content = panel.clone();
    content.children('summary').remove();
    const text = documentText(content).slice(0, 6_000);
    if (text) panels[type].push(text);
  }
  return panels;
}
