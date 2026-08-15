import { Request, Response, NextFunction } from 'express';
import { StatusCodes } from 'http-status-codes';
import logger from '../logger';

export class AppError extends Error {
  constructor(
    public statusCode: number = StatusCodes.INTERNAL_SERVER_ERROR,
    public message: string = 'Internal Server Error',
  ) {
    super(message);
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

// Joi validation errors attach a non-standard `isJoi` flag to the Error instance.
type JoiLikeError = Error & { isJoi?: boolean };

export const errorHandler = (
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): Response => {
  const error = err instanceof Error ? err : new Error(String(err));

  logger.error('Error occurred', {
    message: error.message,
    stack: error.stack,
    path: req.path,
    method: req.method,
  });

  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      message: err.message,
    });
  }

  // Validation error - check for Joi error structure
  if (
    err instanceof Error &&
    (err.name === 'ValidationError' || (err as JoiLikeError).isJoi === true)
  ) {
    return res.status(StatusCodes.BAD_REQUEST).json({
      success: false,
      message: error.message || 'Validation error',
    });
  }

  // Default error
  return res.status(StatusCodes.INTERNAL_SERVER_ERROR).json({
    success: false,
    message: 'Internal Server Error',
  });
};
