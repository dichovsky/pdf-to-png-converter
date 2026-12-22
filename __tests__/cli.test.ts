import fs from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { HELP_TEXT, getVersion, run } from '../src/cli.js';
import { assertValidPdfToPngOptions, pdfToPng } from '../src/pdfToPng.js';

vi.mock('../src/pdfToPng.js', async (importOriginal) => {
    const actual = await importOriginal<typeof import('../src/pdfToPng.js')>();
    return {
        ...actual,
        assertValidPdfToPngOptions: vi.fn(actual.assertValidPdfToPngOptions),
        pdfToPng: vi.fn().mockResolvedValue([]),
    };
});

function setArgv(...args: string[]): void {
    process.argv = ['node', 'cli.js', ...args];
}

describe('CLI', () => {
    let exitSpy: MockInstance;
    let logSpy: MockInstance;
    let errorSpy: MockInstance;
    let originalArgv: string[];

    beforeEach(() => {
        originalArgv = process.argv;
        exitSpy = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
        logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
        errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        vi.mocked(assertValidPdfToPngOptions).mockClear();
        vi.mocked(pdfToPng).mockReset().mockResolvedValue([]);
    });

    afterEach(() => {
        process.argv = originalArgv;
        vi.restoreAllMocks();
        vi.unstubAllEnvs();
    });

    it('prints help and does not invoke conversion', async () => {
        setArgv('--help');
        await run();
        expect(logSpy).toHaveBeenCalledWith(HELP_TEXT);
        expect(exitSpy).toHaveBeenCalledWith(0);
        expect(pdfToPng).not.toHaveBeenCalled();
    });

    it('prints the package version', async () => {
        setArgv('--version');
        await run();
        expect(logSpy).toHaveBeenCalledWith(expect.stringMatching(/^v\d+\.\d+\.\d+/));
        expect(exitSpy).toHaveBeenCalledWith(0);
    });

    it('stringifies a non-Error failure while printing the package version', async () => {
        logSpy.mockImplementationOnce(() => {
            throw 'stdout failed';
        });
        setArgv('--version');

        await run();

        expect(errorSpy).toHaveBeenCalledWith('stdout failed');
        expect(exitSpy).toHaveBeenCalledWith(1);
    });

    it('reports a package-version lookup failure through the CLI', async () => {
        vi.spyOn(fs, 'readFileSync').mockImplementation(() => {
            throw new Error('ENOENT');
        });
        setArgv('--version');
        await run();
        expect(errorSpy).toHaveBeenCalledWith('Cannot determine package version: package.json missing or malformed');
        expect(exitSpy).toHaveBeenCalledWith(1);
        expect(pdfToPng).not.toHaveBeenCalled();
    });

    it('normalizes version read failures to a stable error', () => {
        vi.spyOn(fs, 'readFileSync').mockImplementation(() => {
            throw new Error('ENOENT');
        });
        expect(() => getVersion()).toThrow('Cannot determine package version: package.json missing or malformed');
    });

    it('requires a positional PDF path', async () => {
        setArgv();
        await run();
        expect(errorSpy).toHaveBeenCalledWith('Error: <pdf-file-path> is required.');
        expect(errorSpy).toHaveBeenCalledWith(HELP_TEXT);
        expect(exitSpy).toHaveBeenCalledWith(1);
        expect(pdfToPng).not.toHaveBeenCalled();
    });

    it.each([
        [['a.pdf', 'b.pdf', '--output-folder', '/out'], 'received 2 arguments: "a.pdf", "b.pdf".'],
        [['a.pdf', 'b.pdf', 'c.pdf', '--output-folder', '/out'], 'received 3 arguments: "a.pdf", "b.pdf", "c.pdf".'],
        // Valueless flags take no argument, so a stray "false" is a second positional and not a way to switch the flag off.
        [['test.pdf', '--output-folder', '/out', '--use-system-fonts', 'false'], 'received 2 arguments: "test.pdf", "false".'],
        [['--silent', 'false', 'test.pdf', '--output-folder', '/out'], 'received 2 arguments: "false", "test.pdf".'],
        // An unquoted space in an option value splits it into a second positional.
        [['test.pdf', '--output-folder', 'My', 'Out'], 'received 2 arguments: "test.pdf", "Out".'],
        // Five arguments are the most that the error names in full.
        [['a', 'b', 'c', 'd', 'e', '--output-folder', '/out'], 'received 5 arguments: "a", "b", "c", "d", "e".'],
        // A shell glob that expands to many files names only the first five and counts the rest.
        [['a', 'b', 'c', 'd', 'e', 'f', '--output-folder', '/out'], 'received 6 arguments: "a", "b", "c", "d", "e", and 1 more.'],
        [
            [...Array.from({ length: 1000 }, (_, index) => `scan-${index}.pdf`), '--output-folder', '/out'],
            'received 1000 arguments: "scan-0.pdf", "scan-1.pdf", "scan-2.pdf", "scan-3.pdf", "scan-4.pdf", and 995 more.',
        ],
    ])('rejects more than one positional argument and names up to five of them', async (args, received) => {
        setArgv(...args);
        await run();
        expect(errorSpy).toHaveBeenCalledWith(`Error: Expected exactly one <pdf-file-path> but ${received}`);
        expect(errorSpy).toHaveBeenCalledWith(HELP_TEXT);
        expect(exitSpy).toHaveBeenCalledWith(1);
        expect(pdfToPng).not.toHaveBeenCalled();
    });

    it('requires output folder except in metadata mode', async () => {
        setArgv('test.pdf');
        await run();
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('CLI requires --output-folder'));
        expect(pdfToPng).not.toHaveBeenCalled();
    });

    it('prints help and rejects an unknown option before conversion', async () => {
        setArgv('test.pdf', '--unknown-option');
        await run();
        expect(errorSpy).toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledWith(HELP_TEXT);
        expect(exitSpy).toHaveBeenCalledWith(1);
        expect(pdfToPng).not.toHaveBeenCalled();
    });

    it('stringifies a non-Error argument-parser failure', async () => {
        vi.doMock('node:util', () => ({
            parseArgs: (): never => {
                throw 'argument parsing failed';
            },
        }));
        vi.resetModules();

        try {
            const { run: runWithFailingParser } = await import('../src/cli.js');
            setArgv('test.pdf');

            await runWithFailingParser();

            expect(errorSpy).toHaveBeenCalledWith('argument parsing failed');
            expect(errorSpy).toHaveBeenCalledWith(HELP_TEXT);
            expect(exitSpy).toHaveBeenCalledWith(1);
            expect(pdfToPng).not.toHaveBeenCalled();
        } finally {
            vi.doUnmock('node:util');
            vi.resetModules();
        }
    });

    it.each([
        [['test.pdf', '--output-folder', '/out', '--viewport-scale', 'abc'], '--viewport-scale must be a valid number.'],
        [['test.pdf', '--output-folder', '/out', '--verbosity-level', '1.5'], '--verbosity-level must be a valid integer.'],
        [['test.pdf', '--output-folder', '/out', '--concurrency-limit', '2x'], '--concurrency-limit must be a valid integer.'],
        [['test.pdf', '--output-folder', '/out', '--disable-font-face', 'maybe'], 'Invalid boolean value: "maybe"'],
        [['test.pdf', '--output-folder', '/out', '--pages-to-process', '1,,3'], 'Invalid integer in list: empty value.'],
        [['test.pdf', '--output-folder', '/out', '--pages-to-process', '1,nope,3'], 'Invalid integer in list: "nope".'],
    ])('reports lexical option errors before conversion', async (args, message) => {
        setArgv(...args);
        await run();
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining(message));
        expect(pdfToPng).not.toHaveBeenCalled();
    });

    it('passes normalized CLI policy options to the public conversion interface exactly once', async () => {
        setArgv(
            'test.pdf',
            '--output-folder',
            '/out',
            '--viewport-scale',
            '2',
            '--use-system-fonts',
            '--disable-font-face',
            'false',
            '--enable-xfa',
            'true',
            '--pdf-file-password',
            'secret',
            '--pages-to-process',
            '1,2',
            '--verbosity-level',
            '1',
            '--process-pages-in-parallel',
            '--concurrency-limit',
            '2',
            '--render-in-worker-threads',
        );
        // `--disable-font-face false` is ignored: the validation pass coerces it to true and warns once per process.
        vi.spyOn(process, 'emitWarning').mockImplementation(() => undefined);
        await run();

        expect(pdfToPng).toHaveBeenCalledTimes(1);
        expect(pdfToPng).toHaveBeenCalledWith('test.pdf', {
            outputFolder: '/out',
            outputFileMaskFunc: undefined,
            viewportScale: 2,
            useSystemFonts: true,
            disableFontFace: true,
            enableXfa: true,
            pdfFilePassword: 'secret',
            pagesToProcess: [1, 2],
            verbosityLevel: 1,
            returnMetadataOnly: false,
            returnPageContent: false,
            processPagesInParallel: true,
            concurrencyLimit: 2,
            renderInWorkerThreads: true,
            maxInputBytes: 256 * 1024 * 1024,
        });
        expect(logSpy).toHaveBeenCalledWith('Successfully processed 0 page(s).');
    });

    it('reads the PDF password from PDF_TO_PNG_PASSWORD when --pdf-file-password is absent', async () => {
        vi.stubEnv('PDF_TO_PNG_PASSWORD', 'env-password');
        setArgv('test.pdf', '--output-folder', '/out');
        await run();

        expect(pdfToPng).toHaveBeenCalledWith('test.pdf', expect.objectContaining({ pdfFilePassword: 'env-password' }));
    });

    it('prefers --pdf-file-password over PDF_TO_PNG_PASSWORD', async () => {
        vi.stubEnv('PDF_TO_PNG_PASSWORD', 'env-password');
        setArgv('test.pdf', '--output-folder', '/out', '--pdf-file-password', 'flag-password');
        await run();

        expect(pdfToPng).toHaveBeenCalledWith('test.pdf', expect.objectContaining({ pdfFilePassword: 'flag-password' }));
    });

    it.each([
        ['empty', ''],
        ['unset', undefined],
    ])('passes no password when PDF_TO_PNG_PASSWORD is %s', async (_state, value) => {
        vi.stubEnv('PDF_TO_PNG_PASSWORD', value);
        setArgv('test.pdf', '--output-folder', '/out');
        await run();

        expect(pdfToPng).toHaveBeenCalledWith('test.pdf', expect.objectContaining({ pdfFilePassword: undefined }));
    });

    it('never prints a password it was given, on success or on failure', async () => {
        vi.stubEnv('PDF_TO_PNG_PASSWORD', 'env-secret');
        setArgv('test.pdf', '--output-folder', '/out', '--pdf-file-password', 'flag-secret');
        await run();
        vi.mocked(pdfToPng).mockRejectedValueOnce(new Error('render failed'));
        await run();

        const printed = JSON.stringify([...logSpy.mock.calls, ...errorSpy.mock.calls]);
        expect(printed).toContain('Successfully processed');
        expect(printed).toContain('render failed');
        expect(printed).not.toContain('env-secret');
        expect(printed).not.toContain('flag-secret');
    });

    it('documents the password environment variable in the help text', () => {
        expect(HELP_TEXT).toContain('PDF_TO_PNG_PASSWORD');
    });

    it('normalizes an omitted metadata flag to file mode before applying CLI policy', async () => {
        setArgv('test.pdf');
        await run();

        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('CLI requires --output-folder'));
        expect(pdfToPng).not.toHaveBeenCalled();
    });

    it('prints file progress before starting conversion', async () => {
        setArgv('test.pdf', '--output-folder', '/out');
        await run();

        expect(logSpy.mock.calls.slice(0, 2)).toEqual([['Processing PDF: test.pdf'], ['Output folder: /out']]);
        expect(logSpy.mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(pdfToPng).mock.invocationCallOrder[0]);
        expect(logSpy.mock.invocationCallOrder[1]).toBeLessThan(vi.mocked(pdfToPng).mock.invocationCallOrder[0]);
    });

    it('prints metadata JSON even in silent mode', async () => {
        vi.mocked(pdfToPng).mockResolvedValueOnce([
            { kind: 'metadata', pageNumber: 1, name: 'page.png', path: '', content: undefined, width: 10, height: 20, rotation: 0 },
        ]);
        setArgv('test.pdf', '--return-metadata-only', '--silent');
        await run();
        expect(pdfToPng).toHaveBeenCalledWith('test.pdf', expect.objectContaining({ returnMetadataOnly: true }));
        expect(logSpy).toHaveBeenCalledWith(expect.stringContaining('"pageNumber": 1'));
    });

    it('suppresses progress and success chatter in silent file mode', async () => {
        setArgv('test.pdf', '--output-folder', '/out', '--silent');
        await run();
        expect(pdfToPng).toHaveBeenCalledTimes(1);
        expect(logSpy).not.toHaveBeenCalled();
    });

    it('routes console output written during the conversion to stderr and restores the console afterwards', async () => {
        const consoleBefore = { log: console.log, info: console.info };
        vi.mocked(pdfToPng).mockImplementationOnce(async () => {
            // pdf.js writes Info lines (verbosity 5) with console.info and deprecation notices with console.log.
            console.info('Info: (while reading XRef): FormatError');
            console.log('Deprecated API usage: example');
            return [];
        });
        setArgv('test.pdf', '--return-metadata-only', '--verbosity-level', '5');
        await run();

        expect(errorSpy).toHaveBeenCalledWith('Info: (while reading XRef): FormatError');
        expect(errorSpy).toHaveBeenCalledWith('Deprecated API usage: example');
        // Only the metadata document reaches stdout.
        expect(logSpy.mock.calls).toEqual([['[]']]);
        expect(console.log).toBe(consoleBefore.log);
        expect(console.info).toBe(consoleBefore.info);
    });

    it('restores the console when the conversion fails', async () => {
        const consoleBefore = { log: console.log, info: console.info };
        vi.mocked(pdfToPng).mockRejectedValueOnce(new Error('render failed'));
        setArgv('test.pdf', '--output-folder', '/out');
        await run();

        expect(exitSpy).toHaveBeenCalledWith(1);
        expect(console.log).toBe(consoleBefore.log);
        expect(console.info).toBe(consoleBefore.info);
    });

    it('prints public conversion errors and exits 1', async () => {
        vi.mocked(pdfToPng).mockRejectedValueOnce(new Error('render failed'));
        setArgv('test.pdf', '--output-folder', '/out');
        await run();
        expect(logSpy).toHaveBeenCalledWith('Processing PDF: test.pdf');
        expect(logSpy).toHaveBeenCalledWith('Output folder: /out');
        expect(errorSpy).toHaveBeenCalledWith('Error:');
        expect(errorSpy).toHaveBeenCalledWith('render failed');
        expect(exitSpy).toHaveBeenCalledWith(1);
    });

    it('reports semantic validation before CLI policy or progress output', async () => {
        setArgv('test.pdf', '--viewport-scale', '0');
        await run();
        expect(logSpy).not.toHaveBeenCalled();
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('viewportScale must be a finite number greater than 0'));
        expect(errorSpy).not.toHaveBeenCalledWith(expect.stringContaining('CLI requires --output-folder'));
        expect(pdfToPng).not.toHaveBeenCalled();
    });

    it('routes semantic validation failures as usage errors even when they have a cause', async () => {
        vi.mocked(assertValidPdfToPngOptions).mockImplementationOnce(() => {
            throw new Error('invalid normalized options', { cause: new Error('validation detail') });
        });
        setArgv('test.pdf', '--output-folder', '/out');
        await run();

        expect(errorSpy).toHaveBeenCalledWith('Error: invalid normalized options');
        expect(errorSpy).not.toHaveBeenCalledWith('Error:');
        expect(logSpy).not.toHaveBeenCalled();
        expect(pdfToPng).not.toHaveBeenCalled();
    });

    it('normalizes non-Error validation failures as usage errors', async () => {
        vi.mocked(assertValidPdfToPngOptions).mockImplementationOnce(() => {
            throw 'invalid options from an external validator';
        });
        setArgv('test.pdf', '--output-folder', '/out');
        await run();

        expect(errorSpy).toHaveBeenCalledWith('Error: invalid options from an external validator');
        expect(logSpy).not.toHaveBeenCalled();
        expect(pdfToPng).not.toHaveBeenCalled();
    });

    it('stringifies a non-Error failure from the CLI policy boundary', async () => {
        const normalizedOptions = vi.mocked(assertValidPdfToPngOptions)({ outputFolder: '/out' });
        vi.mocked(assertValidPdfToPngOptions)
            .mockClear()
            .mockImplementationOnce(
                () =>
                    new Proxy(normalizedOptions, {
                        get(target, property, receiver) {
                            if (property === 'returnMetadataOnly') throw 'CLI policy failed';
                            return Reflect.get(target, property, receiver) as unknown;
                        },
                    }),
            );
        setArgv('test.pdf', '--output-folder', '/out');

        await run();

        expect(errorSpy).toHaveBeenCalledWith('Error: CLI policy failed');
        expect(exitSpy).toHaveBeenCalledWith(1);
        expect(pdfToPng).not.toHaveBeenCalled();
    });

    it('prints non-Error conversion rejections with the same conversion-error shape', async () => {
        vi.mocked(pdfToPng).mockRejectedValueOnce('render failed');
        setArgv('test.pdf', '--output-folder', '/out');
        await run();
        expect(errorSpy).toHaveBeenCalledWith('Error:');
        expect(errorSpy).toHaveBeenCalledWith('render failed');
        expect(exitSpy).toHaveBeenCalledWith(1);
    });

    it('does not show usage help when a conversion error matches the missing-path message', async () => {
        vi.mocked(pdfToPng).mockRejectedValueOnce(new Error('<pdf-file-path> is required.'));
        setArgv('test.pdf', '--output-folder', '/out');
        await run();

        expect(errorSpy).toHaveBeenCalledWith('Error:');
        expect(errorSpy).toHaveBeenCalledWith('<pdf-file-path> is required.');
        expect(errorSpy).not.toHaveBeenCalledWith(HELP_TEXT);
        expect(exitSpy).toHaveBeenCalledWith(1);
    });

    it('rejects the CLI-only return-page-content flag', async () => {
        setArgv('test.pdf', '--output-folder', '/out', '--return-page-content');
        await run();
        expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('--return-page-content is not supported'));
        expect(pdfToPng).not.toHaveBeenCalled();
    });

    it('runs automatically when the module is loaded as the CLI entry point', async () => {
        vi.resetModules();
        process.argv = ['node', resolve(__dirname, '../src/cli.ts'), '--help'];

        try {
            await import('../src/cli.js');

            expect(logSpy).toHaveBeenCalledWith(HELP_TEXT);
            expect(exitSpy).toHaveBeenCalledWith(0);
            expect(pdfToPng).not.toHaveBeenCalled();
        } finally {
            vi.resetModules();
        }
    });

    it.each([
        ['a path that does not exist', '/nonexistent/pdf-to-png-converter-entry'],
        ['missing', undefined],
        ['a different existing file', __filename],
    ])('does not run when the module is loaded while argv[1] is %s', async (_label, entry) => {
        vi.resetModules();
        process.argv = entry === undefined ? ['node'] : ['node', entry, '--help'];

        try {
            await import('../src/cli.js');

            expect(logSpy).not.toHaveBeenCalled();
            expect(errorSpy).not.toHaveBeenCalled();
            expect(exitSpy).not.toHaveBeenCalled();
        } finally {
            vi.resetModules();
        }
    });
});
