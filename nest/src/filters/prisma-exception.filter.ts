import { Catch, ArgumentsHost, HttpStatus, Logger } from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { isStructuredError } from '@prisma/orm-postgres/runtime';
import { Response, Request } from 'express';

/** Postgres SQLSTATE for a unique constraint violation. */
const UNIQUE_VIOLATION = '23505';

/**
 * The fields of the driver's `SqlQueryError` that this filter reads. Prisma 8
 * raises it for any statement the database rejects; it is recognised by its
 * `kind`, like `SqlQueryError.is` does, rather than by class.
 */
interface SqlQueryErrorLike extends Error {
  kind: 'sql_query';
  sqlState?: string;
  constraint?: string;
}

/** Finds a SQL query error on `err` or anywhere on its `cause` chain. */
function findSqlQueryError(err: unknown): SqlQueryErrorLike | undefined {
  for (let e = err, depth = 0; e && depth < 5; depth++) {
    if (
      e instanceof Error &&
      (e as Partial<SqlQueryErrorLike>).kind === 'sql_query'
    ) {
      return e as SqlQueryErrorLike;
    }
    e = (e as { cause?: unknown }).cause;
  }
  return undefined;
}

export function isPrismaUniqueError(err: unknown): boolean {
  return findSqlQueryError(err)?.sqlState === UNIQUE_VIOLATION;
}

function isPrismaError(err: unknown): boolean {
  return findSqlQueryError(err) !== undefined || isStructuredError(err);
}

@Catch()
export class PrismaExceptionFilter extends BaseExceptionFilter {
  private readonly logger = new Logger(PrismaExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    // Anything that is not a database error gets Nest's default handling.
    if (!isPrismaError(exception)) {
      return super.catch(exception, host);
    }

    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    const sqlError = findSqlQueryError(exception);
    if (sqlError?.sqlState === UNIQUE_VIOLATION) {
      this.logger.error(
        `Prisma Error [${sqlError.sqlState}]: ${sqlError.message}`,
      );

      return res.status(HttpStatus.CONFLICT).json({
        statusCode: HttpStatus.CONFLICT,
        message: 'Unique constraint failed',
        error: 'Conflict',
        path: req.url,
        sqlState: sqlError.sqlState,
      });
    }

    const code = sqlError?.sqlState ?? (exception as { code?: string }).code;
    const message = (exception as Error).message;
    this.logger.error(`Prisma Error [${code}]: ${message}`);

    return res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message,
      path: req.url,
      code,
    });
  }
}
