// The sample files the app can hand out, so a person can try the Import Center (and see every screen filled in) before
// they have a real export to hand. Only the descriptions live here, so a screen can know a sample exists without
// pulling in the generator; the file itself is built by app/api/samples/[id]/route.ts.
//
// Everything in a sample is made up, and the files are named SAMPLE-..., which is how the app recognises them: while
// one is loaded, every screen and export says that some of what it shows is sample data.

export type SampleFile = {
  id: string;
  source: string;
  reportType: string;
  fileName: string;
  /** One line for the person about to download it. */
  about: string;
};

export const SAMPLE_FILES: readonly SampleFile[] = [
  {
    id: "shopify-orders",
    source: "shopify",
    reportType: "orders",
    fileName: "SAMPLE-shopify-orders.csv",
    about: "About 1,600 made-up orders over 90 days, in the same columns as Shopify's Export orders file.",
  },
];

export function sampleFileFor(source: string, reportType: string): SampleFile | null {
  return SAMPLE_FILES.find((file) => file.source === source && file.reportType === reportType) ?? null;
}

export function sampleFileById(id: string): SampleFile | null {
  return SAMPLE_FILES.find((file) => file.id === id) ?? null;
}
