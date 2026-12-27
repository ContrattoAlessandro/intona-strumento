// Il righello sullo schermo: quanti pixel vale un millimetro su questo telefono. Solo funzioni pure.

/** Lato corto di una tessera (bancomat, patente, carta d'identità), in mm: ci sta in larghezza su ogni telefono. */
export const CARD = 53.98;

/** Limiti ragionevoli in pixel per millimetro, e il valore più comune da cui partire. */
export const SCALE = { min: 4.2, max: 8, usual: 6.1 };

export const validScale = (scale) => typeof scale === 'number' && scale >= SCALE.min && scale <= SCALE.max;

/** Il righello serve solo se lo schermo si può appoggiare alla pompa e l'estrazione ci sta tutta. */
export const fits = (mm, scale, height) => (mm + 14) * scale <= height;
