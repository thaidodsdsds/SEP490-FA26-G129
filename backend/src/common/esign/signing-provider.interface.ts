export interface PdfSigningRequest {
  pdfBuffer: Buffer;
  signerName: string;
  reason: string;
  location?: string;
  contactInfo?: string;
  documentCode?: string;
}

export interface PdfSigningResult {
  signedPdfBuffer: Buffer;
  provider: string;
  certificateSubject: string;
  certificateIssuer: string;
  certificateSerial: string;
  documentSha256: string;
  signedAt: string;
  tsaAuthority?: string | null;
  tsaTimestamp?: string | null;
  tsaUrl?: string | null;
}

export interface PdfSigningProvider {
  readonly providerName: string;
  signPdf(request: PdfSigningRequest): Promise<PdfSigningResult>;
}
