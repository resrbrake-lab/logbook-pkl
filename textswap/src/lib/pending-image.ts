/**
 * Hand-off of the image picked on the home page to the editor (client-side
 * navigation only, nothing is uploaded). A refresh clears it by design.
 */
export type PendingImage = { file: File; instruction: string };

let pending: PendingImage | null = null;

export const setPendingImage = (p: PendingImage) => {
  pending = p;
};
export const peekPendingImage = () => pending;
export const clearPendingImage = () => {
  pending = null;
};
