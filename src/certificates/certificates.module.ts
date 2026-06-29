import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CoursesModule } from '../courses/courses.module';
import { CertificateIssuerHandler } from './infrastructure/events/certificate-issuer.handler';
import { PrismaCertificateReadAdapter } from './infrastructure/persistence/prisma-certificate-read.adapter';
import { CERTIFICATE_READ_PORT } from './domain/ports/certificate-read.port';
import { VerifyCertificateUseCase } from './application/use-cases/verify-certificate.use-case';
import { GenerateCertificatePdfUseCase } from './application/use-cases/generate-certificate-pdf.use-case';
import { CertificatesController } from './presentation/certificates.controller';
import { PublicCertificatesController } from './presentation/public-certificates.controller';
import { STORAGE_PROVIDER } from '../media/application/ports/storage-provider.port';
import { S3StorageAdapter } from '../media/infrastructure/storage/s3-storage.adapter';

// NOTE: the PDF use case lazily `require('puppeteer')` at runtime — run
// `npm install puppeteer` before exercising GET /certificates/:code/pdf.
// (OutboxPublisher + InProcessDomainEventDispatcher come from the @Global EventsModule.)
@Module({
  imports: [PrismaModule, CoursesModule],
  controllers: [CertificatesController, PublicCertificatesController],
  providers: [
    CertificateIssuerHandler,
    { provide: CERTIFICATE_READ_PORT, useClass: PrismaCertificateReadAdapter },
    // Phase 7: PDF persistence to S3 (stateless adapter, re-provided here to
    // avoid importing the whole MediaModule).
    { provide: STORAGE_PROVIDER, useClass: S3StorageAdapter },
    VerifyCertificateUseCase,
    GenerateCertificatePdfUseCase,
  ],
})
export class CertificatesModule {}
