'use strict';
// Distinct rows, not count-based extrapolation. The legacy engine receives the
// expanded limit only through the already validated professional call path.
const LEGACY_ROWS=120,PROFESSIONAL_ROWS=1000;
module.exports=Object.freeze({LEGACY_ROWS,PROFESSIONAL_ROWS});
