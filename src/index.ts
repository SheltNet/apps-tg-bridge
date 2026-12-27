import express, {type RequestHandler, type Response,} from 'express';
import * as path from "node:path";
import * as fs from "node:fs";
import {type InitData, parse, validate} from "@tma.js/init-data-node";
import {ApiResponse, AppState, UserDto, UserInfo} from "./models";

loadEnvFiles();

export interface CreateAppOptions {
    configPath?: string;
    mainPageHtml?: string;
    redirectHtml?: string;
    staticRoots?: string[];
    fetchImpl?: typeof fetch;
}

function loadEnvFiles(paths: string[] = [
    '.env',
    '.env.local',
    process.env.NODE_ENV ? `.env.${process.env.NODE_ENV}` : '',
    process.env.NODE_ENV ? `.env.${process.env.NODE_ENV}.local` : '',
].filter(Boolean)): void {
    for (const envPath of paths) {
        if (!fs.existsSync(envPath)) continue;

        const lines = fs.readFileSync(envPath, 'utf-8').split(/\r?\n/);
        for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) continue;

            const eqIndex = trimmed.indexOf('=');
            if (eqIndex <= 0) continue;

            const key = trimmed.slice(0, eqIndex).trim();
            let value = trimmed.slice(eqIndex + 1).trim();

            if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
                value = value.slice(1, -1);
            }

            if (!(key in process.env)) {
                process.env[key] = value;
            }
        }
    }
}

function requiredEnv(name: string): string {
    const value = process.env[name];
    if (!value) {
        throw new Error(`Missing required env var: ${name}`);
    }
    return value;
}

const apiUrl = requiredEnv('API_URL');
const subUrl = requiredEnv('SUB_URL');
const apiKey = requiredEnv('API_KEY');
const port = Number(process.env.HTTP_PORT || process.env.PORT) || 3000;
const botToken = requiredEnv('BOT_TOKEN');

function setInitData(res: Response, initData: InitData): void {
    res.locals.initData = initData;
}

function getInitData(res: Response): InitData | undefined {
    return res.locals.initData;
}

const authMiddleware: RequestHandler = (req, res, next) => {
    const [authType, authData = ''] = (req.header('authorization') || '').split(' ');
    switch (authType) {
        case 'tma':
            try {
                validate(authData, botToken, {expiresIn: 3600});
                setInitData(res, parse(authData));
                return next();
            } catch (e) {
                return res.status(401).json({error: 'Unauthorized'});
            }
        default:
            return res.status(401).json({error: 'Unauthorized'});
    }
};

const showInitDataMiddleware: RequestHandler = (_req, res, next) => {
    const initData = getInitData(res);
    if (!initData) {
        return res.status(401).json({error: 'Unauthorized'});
    }
    res.json(initData);
};

const getInfoMiddleware = (fetchImpl: typeof fetch): RequestHandler => async (_req, res) => {
    const initData = getInitData(res);
    if (!initData?.user?.id) {
        return res.status(401).json({error: 'Unauthorized'});
    }

    try {
        const response = await fetchImpl(`${apiUrl}/users/tgId/${initData.user.id}`, {
            headers: {'Authorization': `Bearer ${apiKey}`},
        });

        if (!response.ok) {
            return res.status(502).json({error: 'Upstream API error'});
        }

        const userResponse = await response.json() as ApiResponse<UserDto>;
        const userDto = userResponse.response;

        return res.json({
            user: userDto,
            sub: userDto ? `${subUrl}/${userDto.id}` : null,
        } satisfies UserInfo);
    } catch (e) {
        console.error(e);
        return res.status(502).json({error: 'Upstream API error'});
    }
};

function readAppConfig(configPath: string): AppState {
    if (!fs.existsSync(configPath)) {
        throw new Error(`Missing app config: ${configPath}`);
    }

    return JSON.parse(fs.readFileSync(configPath, 'utf-8')) as AppState;
}

function safeJson(obj: any) {
    return JSON.stringify(obj)
        .replace(/</g, "\\u003c")
        .replace(/>/g, "\\u003e")
        .replace(/&/g, "\\u0026")
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");
}

function readFirstExistingFile(candidates: string[]): string {
    for (const candidate of candidates) {
        if (fs.existsSync(candidate)) {
            return fs.readFileSync(candidate, 'utf-8');
        }
    }

    throw new Error(`Missing client asset: ${candidates.join(', ')}`);
}

export function createApp({
    configPath = './data/app-config.json',
    mainPageHtml,
    redirectHtml,
    staticRoots = [path.resolve('apps-page/dist'), path.resolve('dist')],
    fetchImpl = globalThis.fetch.bind(globalThis),
}: CreateAppOptions = {}) {
    const app = express();

    for (const distDir of staticRoots) {
        app.use("/assets", express.static(path.join(distDir, "assets")));
        app.use("/lang", express.static(path.join(distDir, "lang")));
    }

    const resolveMainPageHtml = () => mainPageHtml || readFirstExistingFile(staticRoots.map((dir) => path.join(dir, 'index.html')));
    const resolveRedirectHtml = () => redirectHtml || readFirstExistingFile(staticRoots.map((dir) => path.join(dir, 'redirect', 'index.html')));

    app.get("/", async (_req, res, next) => {
        try {
            const state = readAppConfig(configPath);
            const bootstrap = `<script id="__STATE__" type="application/json">${safeJson(state)}</script>`;
            const html = resolveMainPageHtml().replace("<!--STATE-->", bootstrap);
            res.setHeader("Cache-Control", "private, no-store");
            res.type("html").send(html);
        } catch (e) {
            next(e);
        }
    });

    app.get('/redirect', async (_req, res, next) => {
        try {
            const html = resolveRedirectHtml();
            res.setHeader("Cache-Control", "private, no-store");
            res.type("html").send(html);
        } catch (e) {
            next(e);
        }
    });

    app.get('/auth', authMiddleware, showInitDataMiddleware);
    app.get('/info', authMiddleware, getInfoMiddleware(fetchImpl));

    app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
        console.error(err);
        if (res.headersSent) {
            return;
        }

        res.status(500).json({error: 'Internal Server Error'});
    });

    return app;
}

export const app = createApp();

if (require.main === module) {
    console.log(`Listening on port ${port}`);
    app.listen(port);
}
