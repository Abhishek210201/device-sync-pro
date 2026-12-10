/**
 * Validates body, params and query with zod schemas.
 * Parsed values are stored on req.valid so handlers never read raw input.
 */
const validate =
  ({ body, params, query } = {}) =>
  (req, _res, next) => {
    try {
      req.valid = {
        body: body ? body.parse(req.body ?? {}) : undefined,
        params: params ? params.parse(req.params) : undefined,
        query: query ? query.parse(req.query) : undefined,
      };
      next();
    } catch (err) {
      next(err);
    }
  };

module.exports = validate;
