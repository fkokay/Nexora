import { openWorkspacePage, openerOf } from "../pageNavigation";
import type { Direction } from "./paymentInstrumentTypes";

export const PAYMENT_INSTRUMENT_LIST = "finance-instruments";
export const PAYMENT_INSTRUMENT_CREATE = "finance-instrument-create";
export const PAYMENT_INSTRUMENT_SAVED = "nexora:payment-instrument-saved";
export const PAYMENT_INSTRUMENT_NOTICE = "Çek/senet portföye kaydedildi.";

export function openPaymentInstrumentCreate(direction: Direction) {
  openWorkspacePage({
    page: PAYMENT_INSTRUMENT_CREATE, from: PAYMENT_INSTRUMENT_LIST, params: { direction }, replace: false,
    // An existing draft keeps its own direction and fields when Yeni is pressed from the other list tab.
    keepParams: openerOf(PAYMENT_INSTRUMENT_CREATE) === PAYMENT_INSTRUMENT_LIST,
  });
}
