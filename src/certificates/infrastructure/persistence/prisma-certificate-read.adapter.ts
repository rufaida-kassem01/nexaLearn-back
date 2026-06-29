import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import {
  CertificateReadPort,
  CertificateRecord,
} from '../../domain/ports/certificate-read.port';

@Injectable()
export class PrismaCertificateReadAdapter extends CertificateReadPort {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async findByVerificationCode(
    verificationCode: string,
  ): Promise<CertificateRecord | null> {
    const row = await this.prisma.certificate.findUnique({
      where: { verificationCode },
    });
    if (!row) return null;

    return {
      id: row.id,
      userId: row.userId,
      courseId: row.courseId.toString(),
      verificationCode: row.verificationCode,
      pdfUrl: row.pdfUrl,
      studentName: row.studentName,
      courseName: row.courseName,
      instructorName: row.instructorName,
      issuedAt: row.issuedAt,
    };
  }

  async persistPdfUrl(verificationCode: string, pdfUrl: string): Promise<void> {
    await this.prisma.certificate.update({
      where: { verificationCode },
      data: { pdfUrl },
    });
  }
}
