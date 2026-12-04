import { useInterface } from '../lib/interface-provider';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, ChevronDown, Trash2, X } from 'lucide-react';
import { comparisonPrices, loadComparisonRates } from '../lib/comparison-currency';
import styles from './PriceComparison.module.scss';

function listedPrice({ amount, currency, startingAt }, locale, t) {
  const price = new Intl.NumberFormat(locale, {
    style: 'currency', currency, currencyDisplay: 'code', minimumFractionDigits: 0,
  }).format(amount);
  return startingAt ? t('From {price}', { price }) : price;
}

const detailsTimeout = 3000;

function plotPrices(plotted) {
  if (!plotted.length) return { points: [], ticks: [] };
  const prices = plotted.map(({ priceMinor }) => priceMinor);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  const padding = min === max ? Math.max(2, Math.round(max / 10)) : 0;
  const lowerPrice = Math.max(0, min - padding);
  const upperPrice = max + padding;
  const targetStep = Math.max(1, (upperPrice - lowerPrice) / 3);
  const magnitude = 10 ** Math.floor(Math.log10(targetStep));
  const step = [1, 2, 5, 10].map((factor) => factor * magnitude).find((value) => value >= targetStep);
  const bottom = Math.floor(lowerPrice / step) * step;
  const top = Math.ceil(upperPrice / step) * step;
  const y = (price) => 1 - (price - bottom) / (top - bottom);
  return {
    points: plotted.map(({ product, priceMinor }, index) => ({
      product, priceMinor, x: plotted.length === 1 ? 0.5 : index / (plotted.length - 1), y: y(priceMinor),
    })),
    ticks: Array.from({ length: (top - bottom) / step + 1 }, (_, index) => {
      const price = bottom + index * step;
      return { price, y: y(price) };
    }),
  };
}

function PriceLine({ points }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas.getContext('2d');
    if (!context) return;

    function draw() {
      const { width, height } = canvas.getBoundingClientRect();
      const pixelRatio = window.devicePixelRatio;
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      context.scale(pixelRatio, pixelRatio);

      const line = new Path2D();
      line.moveTo(points[0].x * width, points[0].y * height);
      for (const { x, y } of points.slice(1)) line.lineTo(x * width, y * height);

      const color = getComputedStyle(canvas);
      const area = new Path2D(line);
      area.lineTo(width, height);
      area.lineTo(0, height);
      area.closePath();
      const fill = context.createLinearGradient(0, 0, 0, height);
      fill.addColorStop(0, color.getPropertyValue('--price-line-fill').trim());
      fill.addColorStop(1, 'transparent');
      context.fillStyle = fill;
      context.fill(area);
      context.strokeStyle = color.color;
      context.lineWidth = 2;
      context.lineJoin = 'round';
      context.stroke(line);
    }

    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [points]);

  return <canvas className={styles.line} ref={canvasRef} aria-hidden="true" />;
}

export default function PriceComparison({ currency, products, resultCardPages, onPageChange, onRemove, onClear, resultsHeading }) {
  if (!products.length) return null;

  return <ComparisonPanel currency={currency} products={products} resultCardPages={resultCardPages}
    onPageChange={onPageChange} onRemove={onRemove} onClear={onClear} resultsHeading={resultsHeading} />;
}

function ComparisonPanel({ currency, products, resultCardPages, onPageChange, onRemove, onClear, resultsHeading }) {
  const { t } = useInterface();
  const [expanded, setExpanded] = useState(false);
  const toggleRef = useRef(null);

  function jumpToCard(item) {
    onPageChange(resultCardPages.get(item.id));
    setExpanded(false);
    window.requestAnimationFrame(() => {
      const card = document.getElementById(item.id);
      if (!card) return;
      card.focus({ preventScroll: true });
      const top = card.getBoundingClientRect().top - (toggleRef.current?.offsetHeight ?? 0) - 24;
      window.scrollBy({ top });
    });
  }

  function removeProduct(item, fromKeyboard) {
    if (fromKeyboard) {
      if (products.length > 1) toggleRef.current?.focus({ preventScroll: true });
      else resultsHeading.current?.focus();
    }
    onRemove(item);
  }

  return (
    <section className={styles.chart} aria-labelledby="price-comparison-title">
      <div className={styles.header}>
        <h3 className={styles.heading}>
          <button className={styles.toggle} type="button" ref={toggleRef} aria-expanded={expanded}
            aria-controls="price-comparison-content" onClick={() => setExpanded((open) => !open)}>
            <span id="price-comparison-title">{t('Price comparison')}</span>
            <span className={styles.count}>{products.length} {products.length === 1 ? t('product') : t('products')}</span>
            <ChevronDown size={18} aria-hidden />
          </button>
        </h3>
        <button type="button" className={styles.clearAll} onClick={(event) => {
          if (event.detail === 0) resultsHeading.current?.focus();
          onClear();
        }}>
          {t('Clear all')}
        </button>
      </div>
      <div className={styles.content} id="price-comparison-content" hidden={!expanded}>
        {expanded && <ComparisonPlot currency={currency} products={products} resultCardPages={resultCardPages}
          onJumpToCard={jumpToCard} onRemove={removeProduct} />}
      </div>
    </section>
  );
}

function ComparisonPlot({ currency, products, resultCardPages, onJumpToCard, onRemove }) {
  const { locale, t } = useInterface();
  const [selection, setSelection] = useState(null);
  const [hoveredPoint, setHoveredPoint] = useState(null);
  const [hoveredDetails, setHoveredDetails] = useState(null);
  const [focusedDetails, setFocusedDetails] = useState(null);
  const [rateResult, setRateResult] = useState({});
  const [rateAttempt, setRateAttempt] = useState(0);
  const detailsRef = useRef(null);
  const { scale, formatAmount } = useMemo(() => {
    const digits = new Intl.NumberFormat(locale, { style: 'currency', currency }).resolvedOptions().maximumFractionDigits;
    return { scale: 10 ** digits, formatAmount: new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format };
  }, [currency, locale]);
  const { unavailable, points, ticks } = useMemo(() => {
    const { plotted, unavailable } = comparisonPrices(products, currency, rateResult.rates, scale);
    return { unavailable, ...plotPrices(plotted) };
  }, [products, currency, rateResult.rates, scale]);
  const needsRates = products.some((product) => product.currency !== currency);
  const hasConvertedPrices = points.some(({ product }) => product.currency !== currency);
  const activePoint = points.find(({ product }) => product === selection?.product);
  const active = activePoint?.product ?? null;
  const hasKeyboardFocus = active !== null && selection.keyboard && active === focusedDetails;
  const keepDetailsOpen = active && (active === hoveredPoint || active === hoveredDetails || hasKeyboardFocus);

  useEffect(() => {
    if (!needsRates) return;
    let watching = true;
    loadComparisonRates(currency).then(
      (rates) => { if (watching) setRateResult({ rates }); },
      () => { if (watching) setRateResult({ failed: true }); },
    );
    return () => { watching = false; };
  }, [currency, needsRates, rateAttempt]);

  useEffect(() => {
    if (active && selection.keyboard) detailsRef.current?.focus({ preventScroll: true });
  }, [active, selection]);

  useEffect(() => {
    if (!active || keepDetailsOpen) return;
    const timer = window.setTimeout(() => {
      setSelection((current) => current === selection ? null : current);
    }, detailsTimeout);
    return () => window.clearTimeout(timer);
  }, [active, keepDetailsOpen, selection]);

  const hasCard = active && resultCardPages.has(active.id);

  function priceLabel({ product, priceMinor }) {
    return `${product.startingAt ? 'From ' : ''}${product.currency === currency ? '' : '≈ '}${formatAmount(priceMinor / scale)} ${currency}`;
  }

  function previewPoint(event, product) {
    if (event.pointerType === 'touch') return;
    setHoveredPoint(product);
    if (!hasKeyboardFocus && active !== product) setSelection({ product });
  }

  function hideDetails() {
    setSelection(null);
    setHoveredDetails(null);
    setFocusedDetails(null);
  }

  function closeDetails() {
    document.getElementById(`comparison-point-${active.id}`)?.focus({ preventScroll: true });
    hideDetails();
  }

  function removeProduct(event) {
    onRemove(active, event.detail === 0);
    hideDetails();
  }

  return (
    <div onKeyDown={(event) => {
      if (event.key === 'Escape' && active) {
        event.preventDefault();
        closeDetails();
      }
    }}>
      {points.length > 0 && <div className={styles.graph}>
        <span className={styles.priceAxisLabel}>{t('Price (')}{currency})</span>
        <div className={styles.priceTicks} aria-hidden="true">
          {ticks.map(({ price, y }) => (
            <span key={price} style={{ top: `${y * 100}%` }}>{formatAmount(price / scale)}</span>
          ))}
        </div>
        <div className={styles.viewport}>
          <div className={styles.plot} style={{ minWidth: Math.max(100, 40 * points.length) }}>
            <div className={styles.series}>
              {ticks.map(({ price, y }) => (
                <span className={styles.gridline} key={price} style={{ top: `${y * 100}%` }} aria-hidden="true" />
              ))}
              {points.length > 1 && <PriceLine points={points} />}
              {points.map(({ product, priceMinor, x, y }) => (
                <button key={product.id} id={`comparison-point-${product.id}`} className={styles.point} type="button"
                  style={{ left: `${x * 100}%`, top: `${y * 100}%` }} aria-expanded={active?.id === product.id}
                  aria-controls={active?.id === product.id ? 'price-comparison-details' : undefined}
                  aria-label={[product.title, product.storeName, product.variant, priceLabel({ product, priceMinor })].filter(Boolean).join(', ')}
                  onPointerEnter={(event) => previewPoint(event, product)}
                  onPointerLeave={(event) => { if (event.pointerType !== 'touch') setHoveredPoint(null); }}
                  onClick={(event) => setSelection({ product, keyboard: event.detail === 0 })}>
                  <span aria-hidden />
                </button>
              ))}
            </div>
            <div className={styles.orderTicks} aria-hidden="true">
              {points.map(({ product, x }, index) => (
                <span key={product.id} style={{ left: `${x * 100}%` }}>{index + 1}</span>
              ))}
            </div>
          </div>
        </div>
        <span className={styles.orderAxisLabel}>{t('Order added')}</span>
      </div>}
      {hasConvertedPrices && <p className={styles.rateNote}>
        {t('Estimated conversions ·') + ' '} <a href="https://frankfurter.dev/" target="_blank" rel="noopener noreferrer">{t('Frankfurter rates')}</a>
      </p>}
      {unavailable.length > 0 && (
        <div className={styles.missingRates}>
          <p role="status">{rateResult.failed ? t('Could not load exchange rates.') : rateResult.rates
            ? t('An exchange rate to {currency} is unavailable for these products.', { currency }) : t('Getting exchange rates…')}</p>
          {rateResult.failed && <button type="button" onClick={() => {
            setRateResult({});
            setRateAttempt((attempt) => attempt + 1);
          }}>{t('Retry exchange rates')}</button>}
          <ul>
            {unavailable.map((product) => (
              <li key={product.id}>
                <span><strong>{product.title}</strong> · {listedPrice(product, locale, t)}</span>
                <button type="button" aria-label={t('Remove from comparison: {title}', { title: product.title })} onClick={(event) => {
                  onRemove(product, event.detail === 0);
                }}><Trash2 size={15} aria-hidden /> {' ' + t('Remove')}</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {active && (
        <div className={styles.details} id="price-comparison-details" aria-labelledby="comparison-product-title"
          role="group" tabIndex={-1} ref={detailsRef}
          onPointerEnter={(event) => { if (event.pointerType !== 'touch') setHoveredDetails(active); }}
          onPointerLeave={() => setHoveredDetails(null)}
          onFocus={() => setFocusedDetails(active)}
          onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setFocusedDetails(null); }}>
          <div className={styles.product}>
            <strong id="comparison-product-title">{active.title}</strong>
            <p>{[active.storeName, active.variant, priceLabel(activePoint)].filter(Boolean).join(' · ')}</p>
            {active.currency !== currency && <p>{t('Listed price') + ' '} {listedPrice(active, locale, t)}</p>}
          </div>
          <div className={styles.actions}>
            {hasCard ? (
              <button type="button" onClick={() => onJumpToCard(active)}>{t('Go to card')}<ArrowDownToLine size={15} aria-hidden /></button>
            ) : (
              <a href={active.url} target="_blank" rel="noopener noreferrer">
                {t('View at store')}<ArrowUpRight size={15} aria-hidden />
              </a>
            )}
            <button type="button" onClick={removeProduct}>
              <Trash2 size={15} aria-hidden />{t('Remove from comparison')}
            </button>
          </div>
          <button className={styles.close} type="button" aria-label={t('Close product details')} onClick={closeDetails}>
            <X size={18} aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
}
