'use client';

import { useInterface } from '../../lib/interface-provider';
import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowRight, Check, ImagePlus, Plus, Shirt, X } from 'lucide-react';
import { lookCategories, lookColors } from '../../../../packages/ai/src/look-terms';
import { label } from '../../../../packages/ai/src/wardrobe';
import { accountCurrency, countryCode, countryInputMessage, countryName, defaultProfile, departments } from '../../lib/account-fields';
import { useAccount } from '../../lib/account-provider';
import { formatPrice } from '../../lib/format';
import { correctDarkColors, editablePiece, listingKey, lookTotals, pieceRequest, requestKey, runLimited } from '../../lib/look';
import { detectLook, listStores, maxPhotoBytes, photoTypes, searchLookPiece } from '../../lib/search-client';
import CountryInput from '../CountryInput';
import CurrencyOptions from '../CurrencyOptions';
import form from '../SearchWorkspace.module.scss';
import LookSection from './LookSection';
import styles from './LookWorkspace.module.scss';

const firstCards = 10;

function Feedback({ children, error = false }) {
  return (
    <p className={form.feedback} role={error ? 'alert' : 'status'}>
      <AlertCircle size={16} strokeWidth={1.5} aria-hidden />
      <span>{children}</span>
    </p>
  );
}

export default function LookWorkspace() {
  const { t } = useInterface();
  const account = useAccount();
  if (!account) return <p role="status">{t('Loading…')}</p>;
  return <LookForm account={account} />;
}

function LookForm({ account }) {
  const { locale, browserLocale, t } = useInterface();
  const profile = account.profile ?? defaultProfile;
  const [mode, setMode] = useState(null);
  const [modeError, setModeError] = useState('');
  const [destination, setDestination] = useState(null);
  const country = destination === null ? profile.country : countryCode(destination, locale);
  const [sessionCurrency, setCurrency] = useState(null);
  const currency = sessionCurrency ?? accountCurrency(
    account.profile, browserLocale, destination === null ? account.profile?.country : country,
  );
  const [audience, setAudience] = useState(profile.audience ?? '');
  const [onlyFavorites, setOnlyFavorites] = useState(account.websites.length > 0);
  const [photo, setPhoto] = useState(null);
  const [preview, setPreview] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [detecting, setDetecting] = useState(false);
  const [detectionError, setDetectionError] = useState('');
  const [pieces, setPieces] = useState([]);
  const [sections, setSections] = useState({});
  const [picks, setPicks] = useState({});
  const nextId = useRef(1);
  const requests = useRef(new Map());
  const previousCurrency = useRef(currency);
  const detection = useRef(null);
  const piecesHeading = useRef(null);

  useEffect(() => {
    let active = true;
    listStores(new URLSearchParams({ country: 'UA' }))
      .then(({ mode: loaded = 'demo' }) => { if (active) setMode(loaded); })
      .catch((failure) => { if (active) setModeError(failure.message); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const running = requests.current;
    return () => {
      detection.current?.abort();
      for (const controller of running.values()) controller.abort();
    };
  }, []);

  useEffect(() => {
    if (!photo) return undefined;
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const live = mode === 'live';
  const settings = { country, currency, audience, favoriteWebsites: onlyFavorites ? account.websites : [] };
  const included = pieces.filter((piece) => piece.included);
  const searching = included.some(({ id }) => sections[id]?.loading);
  const shown = included.filter(({ id }) => sections[id]);
  const picked = included.filter(({ id }) => picks[id]);
  const { totals, unpriced, startingAt } = lookTotals(picked.map(({ id }) => picks[id].listing));

  useEffect(() => {
    if (searching || previousCurrency.current === currency) return;
    previousCurrency.current = currency;
    setPieces((current) => current.map((piece) => piece.budget ? { ...piece, budget: '' } : piece));
  }, [currency, searching]);

  function currentKey(piece) {
    try {
      return requestKey(pieceRequest(piece, settings, firstCards));
    } catch {
      return null;
    }
  }

  function updateSection(id, change) {
    setSections((current) => ({ ...current, [id]: { ...current[id], ...change } }));
  }

  function reset() {
    detection.current?.abort();
    for (const controller of requests.current.values()) controller.abort();
    requests.current.clear();
    setDetecting(false);
    setDetectionError('');
    setPieces([]);
    setSections({});
    setPicks({});
  }

  function changePhoto(next) {
    if (next && (!photoTypes.includes(next.type) || next.size > maxPhotoBytes || !next.size)) {
      setPhotoError('Choose a JPEG, PNG or WebP image up to 5 MiB.');
      return;
    }
    reset();
    setPhotoError('');
    setPreview('');
    setPhoto(next);
  }

  async function detect() {
    reset();
    const controller = new AbortController();
    detection.current = controller;
    setDetecting(true);
    try {
      const { pieces: found } = await detectLook(photo, { signal: controller.signal });
      if (controller.signal.aborted) return;
      const corrected = await correctDarkColors(found, photo);
      if (controller.signal.aborted) return;
      setPieces(corrected.map((piece) => editablePiece(piece, nextId.current++, profile.sizes[0])));
      if (!found.length) setDetectionError('No clothing was found in this photo. Try a clearer photo or add the pieces yourself.');
      else requestAnimationFrame(() => piecesHeading.current?.focus());
    } catch (failure) {
      if (!controller.signal.aborted) setDetectionError(failure.message);
    } finally {
      if (!controller.signal.aborted) setDetecting(false);
    }
  }

  function changePiece(id, change) {
    setPieces((current) => current.map((piece) => piece.id === id ? { ...piece, ...change } : piece));
  }

  function addPiece() {
    setPieces((current) => [...current, editablePiece({ name: '', categories: ['top'] }, nextId.current++, profile.sizes[0])]);
  }

  async function searchPiece(piece, limit = firstCards) {
    let payload;
    try {
      if (!country) throw new Error(countryInputMessage);
      payload = pieceRequest(piece, settings, limit);
    } catch (failure) {
      updateSection(piece.id, { loading: false, error: failure.message });
      return;
    }
    requests.current.get(piece.id)?.abort();
    const controller = new AbortController();
    requests.current.set(piece.id, controller);
    updateSection(piece.id, { loading: true, error: '' });
    try {
      const response = await searchLookPiece(payload, { signal: controller.signal });
      if (!controller.signal.aborted) updateSection(piece.id, { loading: false, response, limit, key: requestKey(payload) });
    } catch (failure) {
      if (!controller.signal.aborted) updateSection(piece.id, { loading: false, error: failure.message });
    } finally {
      if (requests.current.get(piece.id) === controller) requests.current.delete(piece.id);
    }
  }

  async function searchAll(event) {
    event.preventDefault();
    if (!live || !country || searching) return;
    const pending = included.filter((piece) => {
      const section = sections[piece.id];
      return !section?.response || section.key !== currentKey(piece);
    });
    setSections((current) => ({ ...current,
      ...Object.fromEntries(pending.map(({ id }, index) => [id, {
        ...current[id], loading: true, error: '', open: current[id]?.open ?? (index === 0 && !shown.length)
      }])) }));
    // Each piece can use several web searches, so run two at a time. Editing is disabled until they finish.
    await runLimited(pending.map((piece) => () => searchPiece(piece)), 2);
  }

  function togglePick(id, listing) {
    setPicks((current) => {
      const next = { ...current };
      if (next[id] && listingKey(next[id].listing) === listingKey(listing)) delete next[id];
      else next[id] = { listing };
      return next;
    });
  }

  function textField(piece, key, title, options = {}) {
    return (
      <label className={form.field}>
        <span>{t(title)}</span>
        <input maxLength={60} {...options} placeholder={t(options.placeholder)} value={piece[key]}
          onChange={(event) => changePiece(piece.id, { [key]: event.target.value })} />
      </label>
    );
  }

  function choice(piece, key, title, values, { none, disabled } = {}) {
    return (
      <label className={form.field}>
        <span>{t(title)}</span>
        <select value={disabled ? '' : piece[key]} disabled={disabled} onChange={(event) => changePiece(piece.id, { [key]: event.target.value })}>
          {none && <option value="">{t(none)}</option>}
          {values.map((value) => <option key={value} value={value}>{t(label(value))}</option>)}
        </select>
      </label>
    );
  }

  return (
    <div className={form.workspace}>
      <section className={form.panel} aria-labelledby="outfit-title">
        <div className={form.heading}>
          <span className={form.sectionIcon}><ImagePlus size={20} strokeWidth={1.5} aria-hidden /></span>
          <h2 id="outfit-title">{t('Outfit photo')}</h2>
        </div>
        {modeError && <Feedback error>{t(modeError)}</Feedback>}
        {mode === 'demo' && <Feedback>{t('Shop the Look needs live search. Start the app with npm run dev from the project root.')}</Feedback>}
        <div className={styles.outfit}>
          {preview && photo && (
            <div className={styles.photo}>
              <img src={preview} alt={t('Your outfit')} onError={() => {
                changePhoto(null);
                setPhotoError('This image could not be previewed. Choose a different file.');
              }} />
              {pieces.map(({ id, included: active, box }, index) => active && box && (
                <span key={id} className={styles.box} aria-hidden style={{
                  top: `${box[0] / 10}%`, left: `${box[1] / 10}%`,
                  height: `${(box[2] - box[0]) / 10}%`, width: `${(box[3] - box[1]) / 10}%`,
                }}><b>{index + 1}</b></span>
              ))}
            </div>
          )}
          <div className={styles.photoActions}>
            <label className={form.upload}>
              <input type="file" accept={photoTypes.join(',')} aria-describedby="outfit-limit" onChange={(event) => {
                const file = event.target.files[0];
                if (file) changePhoto(file);
                event.target.value = '';
              }} />
              <ImagePlus size={19} strokeWidth={1.5} aria-hidden />
              <span>{photo ? t('Replace outfit photo') : t('Choose an outfit photo')}</span>
            </label>
            <p id="outfit-limit" className={form.hint}>
              {t('JPEG, PNG or WebP · up to 5 MiB. The photo is sent to Google Gemini for detection. WhereWear does not store it. A new photo starts a new look.')}
            </p>
            {photoError && <Feedback error>{t(photoError)}</Feedback>}
            <div className={styles.buttonRow}>
              <button type="button" className={form.primaryButton} disabled={!live || !photo || detecting || searching} onClick={detect}>
                {detecting ? t('Finding pieces…') : pieces.length ? t('Detect again') : t('Find pieces')}
                <ArrowRight size={18} strokeWidth={1.5} aria-hidden />
              </button>
              {photo && <button type="button" className={form.secondaryButton} onClick={() => changePhoto(null)}>{t('Remove photo')}</button>}
            </div>
            <p className={form.srOnly} role="status">{detecting ? t('Finding pieces in the photo.') : ''}</p>
            {detectionError && <Feedback error>{t(detectionError)}</Feedback>}
            {!pieces.length && !detecting && (
              <button type="button" className={form.textButton} disabled={!live} onClick={addPiece}>{t('Add pieces without a photo')}</button>
            )}
          </div>
        </div>
      </section>

      {pieces.length > 0 && (
        <section className={form.panel} aria-labelledby="pieces-title">
          <div className={form.heading}>
            <span className={form.sectionIcon}><Shirt size={20} strokeWidth={1.5} aria-hidden /></span>
            <h2 id="pieces-title" tabIndex={-1} ref={piecesHeading}>{t('Review the pieces')}</h2>
          </div>
          <form onSubmit={searchAll}>
            <fieldset className={form.formFields} disabled={searching} aria-label={t('Pieces to search')}>
              <p className={form.hint}>{t('Untick anything you already own and correct any description before searching. Where the photo leaves two readings, both are filled in and the search accepts either.')}</p>
              <ol className={styles.pieces}>
                {pieces.map((piece, index) => (
                  <li key={piece.id} className={styles.piece} data-included={piece.included}>
                    <div className={styles.pieceTop}>
                      <label className={styles.include}>
                        <input type="checkbox" checked={piece.included}
                          onChange={(event) => changePiece(piece.id, { included: event.target.checked })} />
                        <span>{index + 1}. {piece.name || t('New piece')}</span>
                      </label>
                      {!piece.included && <span className={form.hint}>{t('Skipped')}</span>}
                    </div>
                    {piece.included && (
                      <div className={styles.pieceFields}>
                        {textField(piece, 'name', 'Piece', { required: true, placeholder: 'For example, blouse' })}
                        {choice(piece, 'category', 'Type', lookCategories)}
                        {choice(piece, 'otherCategory', 'Or type', lookCategories.filter((value) => value !== 'other'), {
                          none: 'No other type', disabled: piece.category === 'other'
                        })}
                        {choice(piece, 'color', 'Color', lookColors, { none: 'Any' })}
                        {choice(piece, 'otherColor', 'Or color', lookColors, { none: 'No other color', disabled: !piece.color })}
                        {textField(piece, 'cut', 'Cut', { maxLength: 125, placeholder: 'Any, or baggy or straight' })}
                        {textField(piece, 'pattern', 'Pattern', { maxLength: 125, placeholder: 'Any pattern' })}
                        {textField(piece, 'size', 'Size', { placeholder: 'Any size' })}
                        {textField(piece, 'budget', t('Max. price ({currency})', { currency }), { inputMode: 'decimal', placeholder: 'No limit' })}
                        <div className={styles.details}>
                          {textField(piece, 'details', 'Details, separated by commas', { placeholder: 'For example, bow collar', maxLength: 300 })}
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ol>
              <button type="button" className={form.secondaryButton} disabled={pieces.length >= 12} onClick={addPiece}>
                <Plus size={17} strokeWidth={1.5} aria-hidden />{t('Add a piece')}
              </button>
              <div className={styles.settings}>
                <label className={form.field}>
                  <span>{t('Deliver to')}</span>
                  <CountryInput value={destination ?? countryName(profile.country, locale)} onChange={(event) => setDestination(event.target.value)} />
                </label>
                <label className={form.field}>
                  <span>{t('Currency')}</span>
                  <select value={currency} onChange={(event) => setCurrency(event.target.value)}>
                    <CurrencyOptions />
                  </select>
                </label>
                <label className={form.field}>
                  <span>{t('Department')}</span>
                  <select value={audience} onChange={(event) => setAudience(event.target.value)}>
                    <option value="">{t('Any')}</option>
                    {departments.map(([value, title]) => <option key={value} value={value}>{t(title)}</option>)}
                  </select>
                </label>
              </div>
              {account.websites.length > 0 && (
                <label className={form.storeOption}>
                  <input type="checkbox" checked={onlyFavorites} onChange={(event) => setOnlyFavorites(event.target.checked)} />
                  {t('Search only favorite stores')}
                </label>
              )}
              <button type="submit" className={form.primaryButton} disabled={!live || !included.length}>
                {searching ? t('Searching…') : t('Search pieces')}
                <ArrowRight size={18} strokeWidth={1.5} aria-hidden />
              </button>
            </fieldset>
          </form>
        </section>
      )}

      {shown.length > 0 && (
        <section aria-labelledby="look-results-title">
          <h2 id="look-results-title" className={styles.resultsTitle}>{t('Your look')}</h2>
          {picked.length > 0 && (
            <div className={styles.summary}>
              <ul>
                {picked.map(({ id, name }) => (
                  <li key={id}>
                    <Check size={16} aria-hidden />
                    <span><strong>{name}</strong> · <a href={picks[id].listing.url} target="_blank" rel="noopener noreferrer">
                      {picks[id].listing.title}</a></span>
                    <button type="button" className={form.iconButton} aria-label={t('Remove pick for {name}', { name })}
                      onClick={() => togglePick(id, picks[id].listing)}><X size={17} aria-hidden /></button>
                  </li>
                ))}
              </ul>
              <p>{totals.length > 0 && <strong>{startingAt ? t('From ') : ''}{totals.map(([code, minor]) => formatPrice(minor, code, locale)).join(' + ')}</strong>}
                {unpriced > 0 && t(unpriced === 1 ? ' 1 pick has no listed price.' : ' {count} picks have no listed price.', { count: unpriced })}
                {totals.length > 0 && t(' Shipping is not included.')}</p>
            </div>
          )}
          {shown.map((piece) => (
            <LookSection key={piece.id} piece={piece} section={sections[piece.id]} pick={picks[piece.id]?.listing}
              stale={Boolean(sections[piece.id].response) && sections[piece.id].key !== currentKey(piece)}
              onToggle={() => updateSection(piece.id, { open: !sections[piece.id].open })}
              onSearch={(limit) => searchPiece(piece, limit)} onPick={(listing) => togglePick(piece.id, listing)} />
          ))}
        </section>
      )}
    </div>
  );
}
