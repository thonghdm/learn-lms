import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  PayloadTooLargeException,
} from '@nestjs/common';

@Catch(PayloadTooLargeException)
export class SignatureSizeFilter implements ExceptionFilter {
  catch(_error: PayloadTooLargeException, host: ArgumentsHost) {
    host.switchToHttp().getResponse().status(400).json({
      statusCode: 400,
      message: 'A PNG signature up to 512 KB is required',
      error: 'Bad Request',
    });
  }
}
