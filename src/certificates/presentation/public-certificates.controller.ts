import {
  Controller,
  Get,
  Ip,
  NotFoundException,
  Param,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';
import { VerifyCertificateUseCase } from '../application/use-cases/verify-certificate.use-case';
import { GenerateCertificatePdfUseCase } from '../application/use-cases/generate-certificate-pdf.use-case';
import { isValidVerificationCode } from '../application/utils/verification-code.util';
import { CertificatePublicDto } from './certificate.dto';

/**
 * Public, unauthenticated certificate endpoints. Mounted on its own base path
 * (no JwtAuthGuard) and rate-limited to blunt scraping/brute-force and to cap
 * load on the expensive PDF renderer.
 */
@ApiTags('Certificates')
@Controller('certificates')
@UseGuards(ThrottlerGuard)
@Throttle({ default: { limit: 20, ttl: 60000 } })
export class PublicCertificatesController {
  constructor(
    private readonly verifyCertificate: VerifyCertificateUseCase,
    private readonly generatePdf: GenerateCertificatePdfUseCase,
  ) {}

  @Get(':verificationCode/verify')
  @ApiOperation({ summary: 'Verify certificate authenticity (public)' })
  @ApiParam({ name: 'verificationCode', example: 'a1b2c3…64hex' })
  @ApiOkResponse({ type: CertificatePublicDto, description: 'Certificate is authentic.' })
  @ApiNotFoundResponse({ description: 'Certificate not found.' })
  async verify(
    @Param('verificationCode') verificationCode: string,
    @Ip() ip: string,
  ): Promise<CertificatePublicDto> {
    if (!isValidVerificationCode(verificationCode)) {
      throw new NotFoundException('Certificate not found');
    }
    const view = await this.verifyCertificate.execute({
      verificationCode,
      verifierIp: ip,
    });
    if (!view) throw new NotFoundException('Certificate not found');
    return view;
  }

  @Get(':verificationCode/pdf')
  @ApiOperation({ summary: 'Download certificate as a PDF (public)' })
  @ApiParam({ name: 'verificationCode', example: 'a1b2c3…64hex' })
  @ApiProduces('application/pdf')
  @ApiOkResponse({ description: 'PDF document stream.' })
  @ApiNotFoundResponse({ description: 'Certificate not found.' })
  async getPdf(
    @Param('verificationCode') verificationCode: string,
    @Res() res: Response,
  ): Promise<void> {
    if (!isValidVerificationCode(verificationCode)) {
      throw new NotFoundException('Certificate not found');
    }
    const result = await this.generatePdf.execute({ verificationCode });

    // Phase 7: a persisted PDF (S3/CloudFront) → redirect to the stored URL.
    if (result.cached) {
      res.redirect(302, result.pdfUrl);
      return;
    }

    res.setHeader('Content-Type', result.mimeType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.filename}"`,
    );
    res.send(result.buffer);
  }
}
