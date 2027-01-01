#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { assertValidPdfToPngOptions, pdfToPng } from './pdfToPng.js';
import type { PdfToPngOptions } from './types.js';

export const HELP_TEXT = `Usage: pdf-to-png-converter <pdf-file-path> [options]

Options:
  --output-folder <dir>             Folder path where PNG files will be written (required unless --return-metadata-only)
  --viewport-scale <number>         Scale factor applied to each page viewport (1 = 72 dpi; use dpi / 72, e.g. 4.1667 for 300 dpi)
  --use-system-fonts                Attempt to use fonts installed on the host system
  --disable-font-face <true|false>  Draw glyphs as paths (true/false/1/0, default true; false is coerced to true with a process warning)
  --enable-xfa <true|false>         Process XFA form data (true/false/1/0)
  --pdf-file-password <pwd>         Password for encrypted PDFs
  --pages-to-process <n,m,...>      Comma-separated list of 1-based page numbers
  --verbosity-level <number>        pdfjs verbosity level (0=errors, 1=warnings, 5=infos)
  --return-metadata-only            Return page metadata without rendering images
  --process-pages-in-parallel       Process pages concurrently
  --concurrency-limit <number>      Max concurrent pages (parallel) / worker-pool size (worker threads)
  --render-in-worker-threads        Rasterize pages in a pool of worker threads (multi-core)
  --silent                          Suppress progress and success messages (metadata JSON and errors are still printed)
  --version                         Show version
  --help                            Show this help message

Environment:
  PDF_TO_PNG_PASSWORD               Password for encrypted PDFs, used when --pdf-file-password is not given (other local users cannot read it)`;

const CLI_OPTIONS = {
    'output-folder': { type: 'string' },
    'viewport-scale': { type: 'string' },
    'use-system-fonts': { type: 'boolean' },
    'disable-font-face': { type: 'string' },
    'enable-xfa': { type: 'string' },
    'pdf-file-password': { type: 'string' },
    'pages-to-process': { type: 'string' },
    'verbosity-level': { type: 'string' },
    'return-metadata-only': { type: 'boolean' },
    'return-page-content': { type: 'boolean' },
    'process-pages-in-parallel': { type: 'boolean' },
    'concurrency-limit': { type: 'string' },
    'render-in-worker-threads': { type: 'boolean' },
    silent: { type: 'boolean' },
    version: { type: 'boolean' },
    help: { type: 'boolean' },
} as const;

const PARSE_CONFIG = { options: CLI_OPTIONS, allowPositionals: true } as const;
type ParsedValues = ReturnType<typeof parseArgs<typeof PARSE_CONFIG>>['values'];

type CliConversionOptions = ReturnType<typeof assertValidPdfToPngOptions>;

class UsageError extends Error {
    constructor(
        message: string,
        public readonly showHelp = false,
        options?: ErrorOptions,
    ) {
        super(message, options);
        this.name = 'UsageError';
    }
}

class ConversionError extends Error {
    constructor(reason: unknown) {
        super(reason instanceof Error ? reason.message : String(reason), { cause: reason });
        this.name = 'ConversionError';
    }
}

function parseBoolean(value: string | undefined): boolean | undefined {
    if (value === undefined) return undefined;
    if (value === 'true' || value === '1') return true;
    if (value === 'false' || value === '0') return false;
    throw new UsageError(`Invalid boolean value: "${value}". Expected true|false|1|0.`);
}

function parseNumberList(value: string | undefined): number[] | undefined {
    if (value === undefined) return undefined;
    return value.split(',').map((token) => {
        const trimmed = token.trim();
        if (trimmed === '') throw new UsageError('Invalid integer in list: empty value.');
        const parsed = Number(trimmed);
        if (!Number.isInteger(parsed)) throw new UsageError(`Invalid integer in list: "${trimmed}".`);
        return parsed;
    });
}

function parseNumber(value: string | undefined, errorMessage: string, integer = false): number | undefined {
    if (value === undefined) return undefined;
    const parsed = Number(value);
    if (value.trim() === '' || !Number.isFinite(parsed) || (integer && !Number.isInteger(parsed))) {
        throw new UsageError(errorMessage);
    }
    return parsed;
}

/** Maximum number of positional arguments that the multiple-path usage error names. A shell glob can expand to thousands. */
const MAX_LISTED_POSITIONALS = 5;

/** Lists the first {@link MAX_LISTED_POSITIONALS} positional arguments as JSON strings and counts the rest. */
function describePositionals(positionals: string[]): string {
    const listed = positionals.slice(0, MAX_LISTED_POSITIONALS).map((argument) => JSON.stringify(argument));
    const omitted = positionals.length - listed.length;
    return omitted > 0 ? `${listed.join(', ')}, and ${omitted} more` : listed.join(', ');
}

/** The password from `PDF_TO_PNG_PASSWORD`, which unlike `--pdf-file-password` other local users cannot read from a process listing. Empty means unset. */
function passwordFromEnvironment(): string | undefined {
    const password = process.env.PDF_TO_PNG_PASSWORD;
    return password === '' ? undefined : password;
}

function buildConversion(
    values: ParsedValues,
    positionals: string[],
): { pdfFilePath: string; options: CliConversionOptions; silent: boolean } {
    const pdfFilePath = positionals[0];
    if (!pdfFilePath) throw new UsageError('<pdf-file-path> is required.', true);
    if (positionals.length > 1) {
        throw new UsageError(
            `Expected exactly one <pdf-file-path> but received ${positionals.length} arguments: ${describePositionals(positionals)}.`,
            true,
        );
    }

    const rawOptions: PdfToPngOptions = {
        outputFolder: values['output-folder'],
        viewportScale: parseNumber(values['viewport-scale'], '--viewport-scale must be a valid number.'),
        useSystemFonts: values['use-system-fonts'],
        disableFontFace: parseBoolean(values['disable-font-face']),
        enableXfa: parseBoolean(values['enable-xfa']),
        pdfFilePassword: values['pdf-file-password'] ?? passwordFromEnvironment(),
        pagesToProcess: parseNumberList(values['pages-to-process']),
        verbosityLevel: parseNumber(values['verbosity-level'], '--verbosity-level must be a valid integer.', true),
        returnMetadataOnly: values['return-metadata-only'],
        returnPageContent: false,
        processPagesInParallel: values['process-pages-in-parallel'],
        concurrencyLimit: parseNumber(values['concurrency-limit'], '--concurrency-limit must be a valid integer.', true),
        renderInWorkerThreads: values['render-in-worker-threads'],
    };

    let options: CliConversionOptions;
    try {
        // Validate before CLI-only policy and progress output. pdfToPng validates again at its
        // public boundary for callers that bypass this adapter.
        options = assertValidPdfToPngOptions(rawOptions);
    } catch (error: unknown) {
        throw new UsageError(error instanceof Error ? error.message : String(error), false, { cause: error });
    }

    return { pdfFilePath, options, silent: values.silent ?? false };
}

export function getVersion(): string {
    try {
        const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../package.json'), 'utf8')) as { version?: unknown };
        if (typeof pkg.version === 'string' && pkg.version !== '') return pkg.version;
    } catch {
        // Normalized below so packaging defects have one stable CLI error.
    }
    throw new Error('Cannot determine package version: package.json missing or malformed');
}

function fail(error: unknown): void {
    if (error instanceof ConversionError) {
        console.error('Error:');
        console.error(error.message);
    } else {
        console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (error instanceof UsageError && error.showHelp) console.error(HELP_TEXT);
    process.exit(1);
}

/**
 * Runs `task` with `console.log` and `console.info` writing to stderr. pdf.js reports Info lines (verbosity 5) with
 * `console.info`, which is stdout and would corrupt the `--return-metadata-only` JSON; the CLI prints its own output
 * after the task. Worker threads have their own console, which this does not change.
 */
async function withConsoleOnStderr<T>(task: () => Promise<T>): Promise<T> {
    const { log, info } = console;
    console.log = console.error;
    console.info = console.error;
    try {
        return await task();
    } finally {
        console.log = log;
        console.info = info;
    }
}

/** Parses argv, delegates conversion to the public library interface, and prints CLI output. */
export async function run(): Promise<void> {
    let parsed: ReturnType<typeof parseArgs<typeof PARSE_CONFIG>>;
    try {
        parsed = parseArgs(PARSE_CONFIG);
    } catch (error: unknown) {
        console.error(error instanceof Error ? error.message : String(error));
        console.error(HELP_TEXT);
        return process.exit(1);
    }

    if (parsed.values.help) {
        console.log(HELP_TEXT);
        return process.exit(0);
    }
    if (parsed.values.version) {
        try {
            console.log(`v${getVersion()}`);
            return process.exit(0);
        } catch (error: unknown) {
            console.error(error instanceof Error ? error.message : String(error));
            return process.exit(1);
        }
    }

    try {
        const { pdfFilePath, options, silent } = buildConversion(parsed.values, parsed.positionals);

        if (parsed.values['return-page-content']) {
            throw new UsageError(
                '--return-page-content is not supported by the CLI. Use the library API if you need in-memory PNG buffers.',
            );
        }
        if (!options.returnMetadataOnly && options.outputFolder === undefined) {
            throw new UsageError(
                'The CLI requires --output-folder for image conversion. Use --return-metadata-only for stdout-friendly page metadata.',
            );
        }

        if (!options.returnMetadataOnly && !silent) {
            console.log(`Processing PDF: ${pdfFilePath}`);
            console.log(`Output folder: ${options.outputFolder}`);
        }

        let results;
        try {
            results = await withConsoleOnStderr(() => pdfToPng(pdfFilePath, options));
        } catch (error: unknown) {
            throw new ConversionError(error);
        }
        if (options.returnMetadataOnly) {
            console.log(JSON.stringify(results, null, 2));
        } else if (!silent) {
            console.log(`Successfully processed ${results.length} page(s).`);
        }
    } catch (error: unknown) {
        fail(error);
    }
}

try {
    // `node out/cli` runs `out/cli.js` but leaves argv[1] without the extension; require.resolve completes it as Node did.
    if (fs.realpathSync(require.resolve(process.argv[1])) === fs.realpathSync(__filename)) void run();
} catch {
    // No argv path (`node -e`, a REPL) or one that does not resolve means this module was not invoked as the CLI entry.
}
