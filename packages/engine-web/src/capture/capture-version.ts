/**
 * The version of the capture rules this engine was released with, and the
 * newest it reads. What each version changed, and when to bump it, is above
 * its export in capture.ts.
 *
 * In a module of its own because the snippet states it too, and loads none
 * of capture: it tells the API which version it runs, and plays each step
 * by the fingerprint made for that version (fingerprintFor in engine-core).
 */
export const captureVersion = 30;
