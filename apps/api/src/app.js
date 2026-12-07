import express from 'express';
import multer from 'multer';
import { timingSafeEqual } from 'node:crypto';
import { interpretFixture } from './interpret-fixture.js';
import { searchCatalog } from './search.js';
import { lookSearchInput } from './look-search.js';
import { refinementInput } from './refine-search.js';
import { interfaceVersion } from './interface-language.js';
import { isShoppingCurrency } from '../../../packages/geo/currencies.js';
import { InputError, isNonblank, validateCountry, validateSearch } from './validation.js';

const maxPhotoBytes = 5 * 1024 * 1024;
const photoError = 'Choose one JPEG, PNG, or WebP image up to 5 MiB.';
const signatures = {
  'image/jpeg': (bytes) => bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])),
  'image/png': (bytes) => bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
  'image/webp': (bytes) => bytes.subarray(0, 4).toString() === 'RIFF' &&
    bytes.subarray(8, 12).toString() === 'WEBP'
};

const receivePhoto = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxPhotoBytes + 1, files: 1, fields: 2, fieldSize: 64 * 1024 },
  fileFilter(_request, file, callback) {
    if (!Object.hasOwn(signatures, file.mimetype)) return callback(new InputError(photoError));
    callback(null, true);
  }
}).single('reference');

function parseInterpretation(request, response, next) {
  if (!request.is('multipart/form-data')) return next(new InputError('Send multipart form data.'));
  receivePhoto(request, response, (error) => {
    if (error instanceof InputError) return next(error);
    if (error?.code === 'LIMIT_FILE_SIZE' || error?.code === 'LIMIT_FILE_COUNT' ||
        error?.code === 'LIMIT_UNEXPECTED_FILE') return next(new InputError(photoError));
    if (error) return next(new InputError('Send a query, an optional currency, and at most one reference image.'));
    next();
  });
}

function interpretationInput({ body, file }) {
  if (Object.keys(body).some((field) => field !== 'query' && field !== 'currency') ||
      (body.query !== undefined && typeof body.query !== 'string')) {
    throw new InputError('Send the request text in the query field.');
  }
  const query = body.query?.trim();
  const { currency } = body;
  if (currency !== undefined && !isShoppingCurrency(currency)) throw new InputError('Choose a supported currency.');
  if (!isNonblank(query) && !file) throw new InputError('Enter a query or attach a reference image.');
  if (query?.length > 2000) throw new InputError('Use a shorter clothing description.');
  if (file && (file.size > maxPhotoBytes || !signatures[file.mimetype](file.buffer))) {
    throw new InputError(photoError);
  }
  return {
    ...(query && { query }),
    ...(currency && { currency }),
    ...(file && { reference: { bytes: file.buffer, mimeType: file.mimetype } })
  };
}

export function createApp({ loadCatalog, interpretQuery = interpretFixture, searchLive, refineLive, wardrobeReview, wardrobeReviewSecret,
  detectLook, searchLook, loadInterface, deliveryJobs, devRevision }) {
  const app = express();
  app.disable('x-powered-by');

  app.get('/healthz', (_request, response) => response.json({ status: 'ok' }));

  // Keep the documented local Next.js development origin usable from a browser.
  app.use('/api', (request, response, next) => {
    response.vary('Origin');
    if (['http://localhost:3001', 'http://127.0.0.1:3001'].includes(request.get('Origin'))) {
      response.set({
        'Access-Control-Allow-Origin': request.get('Origin'),
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type'
      });
      if (request.method === 'OPTIONS') return response.sendStatus(204);
    }
    next();
  });

  app.get('/api/stores', async (request, response) => {
    if (devRevision) response.set('X-WhereWear-Dev-Revision', devRevision);
    validateCountry(request.query.country, { live: Boolean(searchLive) });
    if (searchLive) return response.json({ mode: 'live', stores: [] });
    const { stores } = await loadCatalog();
    response.json({ stores: stores.map(({ id, name, homepageUrl }) => ({ id, name, homepageUrl })) });
  });

  if (loadInterface) {
    app.get('/api/interface-language/:version/:locale', async (request, response) => {
      if (request.params.version !== interfaceVersion) return response.sendStatus(404);
      const { locale } = request.params;
      try {
        const cached = loadInterface.cached?.(locale);
        if (cached) {
          if (request.query.prepare === '1') {
            response.set('Cache-Control', 'no-store');
            return response.status(200).end();
          }
          response.set('Cache-Control', 'public, max-age=86400');
          return response.json(cached);
        }
        if (request.query.cached === '1') {
          response.set('Cache-Control', 'no-store');
          return response.status(204).end();
        }
        const work = loadInterface(locale);
        if (request.query.prepare === '1' && work) {
          void Promise.resolve(work).catch(() => {});
          response.set('Cache-Control', 'no-store');
          return response.status(202).end();
        }
        const messages = await work;
        if (!messages) return response.sendStatus(503);
        response.set('Cache-Control', 'public, max-age=86400');
        return response.json(messages);
      } catch {
        return response.sendStatus(503);
      }
    });
  }

  app.post('/api/search', express.json(), async (request, response) => {
    if (searchLive) {
      const search = validateSearch(request.body, [], { live: true });
      response.set('Cache-Control', 'no-store');
      try {
        const result = await searchLive(search);
        return response.json(deliveryJobs ? deliveryJobs.start(result) : result);
      } catch {
        const message = 'Live retailer search is unavailable. Try again shortly.';
        console.warn('Live retailer search failed:', message);
        return response.status(503).json({
          error: {
            code: 'LIVE_SEARCH_UNAVAILABLE',
            message
          }
        });
      }
    }
    const catalog = await loadCatalog();
    const query = validateSearch(request.body, catalog.stores);
    response.json(searchCatalog(catalog, query));
  });

  if (deliveryJobs) {
    app.get('/api/delivery-checks/:id', (request, response) => {
      response.set('Cache-Control', 'no-store');
      const result = deliveryJobs.read(request.params.id);
      return result ? response.json(result) : response.sendStatus(404);
    });
  }

  if (searchLive) {
    app.post('/api/refine', express.json(), async (request, response) => {
      const input = refinementInput(request.body);
      response.set('Cache-Control', 'no-store');
      if (!refineLive) {
        return response.status(503).json({ error: {
          code: 'REFINEMENT_UNAVAILABLE', message: 'Set Gemini and Serper API keys to refine a search.'
        } });
      }
      try {
        return response.json(await refineLive(input));
      } catch {
        return response.status(503).json({ error: {
          code: 'REFINEMENT_UNAVAILABLE', message: 'Could not refine this search. Try again shortly.'
        } });
      }
    });
  }

  if (searchLook) {
    app.post('/api/look', parseInterpretation, async (request, response) => {
      const { reference } = interpretationInput(request);
      if (!reference) throw new InputError(photoError);
      response.set('Cache-Control', 'no-store');
      if (!detectLook) {
        return response.status(503).json({ error: {
          code: 'LOOK_UNAVAILABLE', message: 'Set GEMINI_API_KEY to detect pieces in a photo. You can still add pieces yourself.'
        } });
      }
      try {
        return response.json(await detectLook(reference));
      } catch (error) {
        // Provider messages contain no photo data.
        console.warn('Look detection failed:', error.name === 'InterpretationUnavailableError' ? error.message : error.name);
        return response.status(503).json({ error: {
          code: 'LOOK_UNAVAILABLE', message: 'Could not review this photo. Try again, or add the pieces yourself.'
        } });
      }
    });

    app.post('/api/look/search', express.json(), async (request, response) => {
      const input = lookSearchInput(request.body);
      response.set('Cache-Control', 'no-store');
      try {
        const result = await searchLook(input);
        return response.json(deliveryJobs ? deliveryJobs.start(result) : result);
      } catch (error) {
        console.warn('Look piece search failed:', error.name === 'InterpretationUnavailableError' ? error.message : `${error.name}: ${error.message}`);
        return response.status(503).json({ error: {
          code: 'LIVE_SEARCH_UNAVAILABLE', message: 'Live retailer search is unavailable. Try again shortly.'
        } });
      }
    });
  }

  app.post('/api/interpret', parseInterpretation, async (request, response) => {
    const input = interpretationInput(request);
    try {
      response.json(await interpretQuery(input));
    } catch {
      response.status(503).json({
        error: {
          code: 'INTERPRETATION_UNAVAILABLE',
          message: 'Interpretation is unavailable. You can still search with manual filters.'
        }
      });
    }
  });

  if (wardrobeReview && wardrobeReviewSecret) {
    const secret = Buffer.from(wardrobeReviewSecret);
    app.post('/internal/wardrobe-photo-review', (request, response, next) => {
      const provided = Buffer.from(request.get('X-Wardrobe-Review-Secret') ?? '');
      if (provided.length !== secret.length || !timingSafeEqual(provided, secret)) return response.sendStatus(404);
      next();
    }, parseInterpretation, async (request, response) => {
      const { reference } = interpretationInput(request);
      if (!reference) throw new InputError(photoError);
      response.set('Cache-Control', 'no-store');
      try {
        return response.json(await wardrobeReview(reference));
      } catch (error) {
        console.warn('Wardrobe photo review failed:', Number.isInteger(error?.status)
          ? `provider HTTP ${error.status}` : error?.name);
        return response.status(503).json({ error: {
          code: 'WARDROBE_REVIEW_UNAVAILABLE', message: 'Photo analysis is temporarily unavailable.'
        } });
      }
    });
  }

  app.use((_request, response) => {
    response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found.' } });
  });

  app.use((error, _request, response, _next) => {
    if (error instanceof InputError) {
      return response.status(400).json({ error: { code: error.code, message: error.message } });
    }
    if (error.type?.startsWith('entity.') || error.type === 'charset.unsupported' ||
        error.type === 'encoding.unsupported') {
      return response.status(400).json({
        error: { code: 'INVALID_INPUT', message: 'Send a valid JSON search object.' }
      });
    }
    response.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'The request could not be completed.' } });
  });

  return app;
}
