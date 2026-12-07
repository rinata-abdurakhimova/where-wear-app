'use client';

import { useInterface } from '../../../lib/interface-provider';
import { useEffect, useRef, useState } from 'react';
import {
  categories, colorOptions, cutsFor, label, measurementFields, measurementLabels, patternOptions,
} from '../../../../../packages/ai/src/wardrobe';
import { accountRequest, useAccount, useAccountActions } from '../../../lib/account-provider';
import { maxPhotoBytes, photoTypes } from '../../../lib/search-client';
import { AccountLoading, AuthForm } from '../../AccountAccess';
import styles from '../AccountWorkspace.module.scss';

const empty = { category: '', name: '', color: '', cut: '', pattern: '', sizeOnLabel: '', measurements: {} };
const flatWidth = new Set(['underarmWidth', 'shoulderWidth', 'waistWidth', 'hipWidth']);

function Options({ field, value, options, onChange, required = false }) {
  const { t } = useInterface();
  return <label>{t(label(field))}{required ? '' : t(' (optional)')}
    <select name={field} value={value} required={required} onChange={(event) => onChange(field, event.target.value)}>
      <option value="">{required ? t('Choose a category') : t('Leave blank')}</option>
      {options.map((option) => <option key={option} value={option}>{t(label(option))}</option>)}
    </select>
  </label>;
}

function WardrobeForm({ item, onClose, usesGemini }) {
  const { t } = useInterface();
  const { saveWardrobe } = useAccountActions();
  const [draft, setDraft] = useState(() => item ? { ...item, sizeOnLabel: item.size_on_label } : empty);
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState('');
  const [review, setReview] = useState({});
  const [save, setSave] = useState({});
  const reviewSequence = useRef(0);
  const edited = useRef(new Set());
  const measurements = measurementFields(draft.category);
  const cuts = cutsFor(draft.category);
  const photoUrl = item ? '/api/account/wardrobe/' + item.id + '/photo' : preview;

  useEffect(() => {
    if (!photo) {
      setPreview('');
      return;
    }
    const objectUrl = URL.createObjectURL(photo);
    setPreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [photo]);

  useEffect(() => () => { reviewSequence.current += 1; }, []);

  function change(field, value) {
    edited.current.add(field);
    setDraft((previous) => ({
      ...previous, [field]: value,
      ...(field === 'category' && !cutsFor(value).includes(previous.cut) && { cut: '' }),
    }));
  }

  async function choosePhoto(event) {
    const sequence = ++reviewSequence.current;
    const input = event.currentTarget;
    const file = input.files[0];
    edited.current.clear();
    setReview({});
    setPhoto(null);
    setDraft((previous) => ({ ...previous, category: '', color: '', cut: '', pattern: '', measurements: {} }));
    if (!file) return;
    if (!photoTypes.includes(file.type) || !file.size || file.size > maxPhotoBytes) {
      setReview({ error: 'Choose one JPEG, PNG, or WebP photo up to 5 MiB.' });
      input.value = '';
      return;
    }
    setPhoto(file);
    setReview({ loading: true });
    const form = new FormData();
    form.set('photo', file);
    try {
      const suggestions = await accountRequest('wardrobe/review', 'POST', form);
      if (sequence !== reviewSequence.current) return;
      setDraft((previous) => {
        const next = { ...previous };
        if (!edited.current.has('category') && categories.includes(suggestions.category)) next.category = suggestions.category;
        if (suggestions.category !== next.category) return next;
        for (const field of ['color', 'cut', 'pattern']) {
          if (!edited.current.has(field) && suggestions[field]) next[field] = suggestions[field];
        }
        return next;
      });
      setReview({ message: suggestions.category ? 'Check the suggested details before saving.' : 'Choose the category and any visible details.' });
    } catch (error) {
      if (sequence === reviewSequence.current) setReview({ error: error.message });
    }
  }

  async function submit(event) {
    event.preventDefault();
    setSave({ busy: true });
    try {
      await saveWardrobe(item?.id, draft, photo);
      onClose();
    } catch (error) {
      setSave({ error: error.message });
    }
  }

  return (
    <section className={styles.panel} aria-labelledby="wardrobe-form">
      <h2 id="wardrobe-form">{item ? t('Edit wardrobe item') : t('Add a wardrobe item')}</h2>
      <form onSubmit={submit}>
        <fieldset className={styles.editorFields} disabled={save.busy}>
          {!item && <label>{t('Photo')}
            <input name="photo" type="file" required accept={photoTypes.join(',')} onChange={choosePhoto}
              aria-describedby={usesGemini ? 'wardrobe-photo-provider' : undefined} />
            <small>{t('JPEG, PNG, or WebP up to 5 MiB. Show one item clearly.')}</small>
            {usesGemini && <small id="wardrobe-photo-provider" lang="en">Your photo is sent to Google Gemini for item suggestions.</small>}
          </label>}
          {photoUrl && <img className={styles.editorPhoto} src={photoUrl} alt={item?.name || t('Wardrobe item preview')} />}
          {review.loading && <p role="status">{t('Analyzing photo…')}</p>}
          {review.message && <p role="status">{t(review.message)}</p>}
          {review.error && <p role="alert">{t(review.error)}</p>}
          <div className={styles.fields}>
            <Options field="category" value={draft.category} options={categories} onChange={change} required />
            <label>{t('Name (optional)')}
              <input name="name" value={draft.name} maxLength={100} onChange={(event) => change('name', event.target.value)} />
            </label>
            <Options field="color" value={draft.color} options={colorOptions} onChange={change} />
            {cuts.length > 0 && <Options field="cut" value={draft.cut} options={cuts} onChange={change} />}
            <Options field="pattern" value={draft.pattern} options={patternOptions} onChange={change} />
          </div>
          <fieldset className={styles.measurements}>
            <legend>{t('Size & measurements (optional)')}</legend>
            <label>{t('Size on label')}
              <input name="sizeOnLabel" value={draft.sizeOnLabel} maxLength={40} placeholder={t('M, W28/L30, or EU 39')}
                onChange={(event) => change('sizeOnLabel', event.target.value)} />
            </label>
            {measurements.length > 0 && <details open={item && Object.keys(item.measurements).length > 0 ? true : undefined}>
              <summary>{item ? t('Measurements') : t('Add measurements')}</summary>
              <p className={styles.hint}>{t('Enter any measurements you know in centimeters.')}
                {measurements.some((key) => flatWidth.has(key)) && t(' Lay the garment flat when measuring width.')}</p>
              <div className={styles.fields}>
                {measurements.map((key) => (
                  <label key={key}>{t(measurementLabels[key])} {' ' + t('(cm)')}
                    <input name={key} inputMode="decimal" maxLength={16} value={draft.measurements[key] ?? ''}
                      onChange={(event) => {
                        const value = event.target.value;
                        setDraft((previous) => ({ ...previous, measurements: { ...previous.measurements, [key]: value } }));
                      }} />
                  </label>
                ))}
              </div>
            </details>}
          </fieldset>
          <div className={styles.actions}>
            <button className={styles.primary} disabled={!draft.category || (!item && !photo)}>{item ? t('Save changes') : t('Save to wardrobe')}</button>
            <button className={styles.secondary} type="button" onClick={onClose}>{t('Cancel')}</button>
          </div>
        </fieldset>
        {save.error && <p role="alert">{t(save.error)}</p>}
      </form>
    </section>
  );
}

function WardrobeCard({ item, onEdit }) {
  const { t } = useInterface();
  const { removeWardrobe } = useAccountActions();
  const [confirm, setConfirm] = useState(false);
  const [status, setStatus] = useState({});
  const name = item.name || t(label(item.category));
  const measurements = Object.entries(item.measurements);
  const traits = [item.name && label(item.category), label(item.color), label(item.cut), label(item.pattern)]
    .filter(Boolean).map((trait) => t(trait));

  async function remove() {
    setStatus({ busy: true });
    try {
      await removeWardrobe(item.id);
    } catch (error) {
      setStatus({ error: error.message });
    }
  }

  return (
    <article className={styles.panel}>
      <div className={styles.itemPhoto}>
        <img src={'/api/account/wardrobe/' + item.id + '/photo'} alt={name} loading="lazy" />
      </div>
      <h2>{name}</h2>
      {traits.length > 0 && <p>{traits.join(' · ')}</p>}
      {item.size_on_label && <p>{t('Size on label:') + ' '} {item.size_on_label}</p>}
      {measurements.length > 0 && <details><summary>{t('Measurements')}</summary>
        <dl className={styles.measurementList}>
          {measurements.map(([key, value]) => <div key={key}><dt>{measurementLabels[key]}</dt><dd>{value} {' ' + t('cm')}</dd></div>)}
        </dl>
      </details>}
      {confirm ? <>
        <p>{t('Delete this item and its photo?')}</p>
        <div className={styles.actions}>
          <button className={styles.secondary} disabled={status.busy} onClick={remove}>{t('Delete item')}</button>
          <button className={styles.secondary} disabled={status.busy} onClick={() => setConfirm(false)}>{t('Keep item')}</button>
        </div>
      </> : <div className={styles.actions}>
        <button className={styles.secondary} onClick={onEdit}>{t('Edit')}</button>
        <button className={styles.secondary} onClick={() => setConfirm(true)}>{t('Delete')}</button>
      </div>}
      {status.error && <p role="alert">{t(status.error)}</p>}
    </article>
  );
}

export default function WardrobeWorkspace({ usesGemini }) {
  const { t } = useInterface();
  const account = useAccount();
  const [editing, setEditing] = useState(null);
  if (!account) return <AccountLoading />;
  if (!account.user) return <section className={styles.panel}><AuthForm /></section>;
  const item = account.wardrobe.find(({ id }) => id === editing);
  return (
    <div className={styles.workspace} key={account.user.id}>
      {editing && (editing === 'add' || item)
        ? <WardrobeForm key={editing} item={item} onClose={() => setEditing(null)} usesGemini={usesGemini} />
        : <div className={styles.actions}><button className={styles.primary} onClick={() => setEditing('add')}>{t('Add an item')}</button></div>}
      {!account.wardrobe.length && !editing && <p>{t('Add clothes, shoes, and accessories you already own.')}</p>}
      <div className={styles.savedGrid}>
        {account.wardrobe.map((entry) => <WardrobeCard key={entry.id} item={entry} onEdit={() => setEditing(entry.id)} />)}
      </div>
    </div>
  );
}
