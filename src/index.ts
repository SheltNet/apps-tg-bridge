import express, {type RequestHandler, type Response,} from 'express';
import {configDotenv} from "dotenv";
import axios from "axios";
import * as path from "node:path";
import * as fs from "node:fs";
import {AppState} from "../apps-page/src/models.ts";
import {InitData} from "@tma.js/sdk";
import {parse, validate} from "@tma.js/init-data-node";

function setInitData(res: Response, initData: InitData): void {
    res.locals.initData = initData;
}

function getInitData(res: Response): InitData | undefined {
    return res.locals.initData;
}

const authMiddleware: RequestHandler = (req, res, next) => {
    const [authType, authData = ''] = (req.header('authorization') || '').split(' ');
    console.log(req);
    switch (authType) {
        case 'tma':
            try {
                validate(authData, token, {expiresIn: 3600});
                setInitData(res, parse(authData));
                return next();
            } catch (e) {
                return next(e);
            }
        default:
            return next(new Error('Unauthorized'));
    }
};

const showInitDataMiddleware: RequestHandler = (_req, res, next) => {
    const initData = getInitData(res);
    if (!initData) {
        return next(new Error('Cant display init data as long as it was not found'));
    }
    res.json(initData);
};

const getSubMiddleware: RequestHandler = async (req, res, next) => {
    let subUrl: string = null;
    try {
        const userResponse = await axios.get(`${process.env.BASE_URL}/users/tgId/${getInitData(res).user.id}`,
            {headers: {'X-API-KEY': process.env.API_KEY}})
        console.log(userResponse);
        subUrl = `${process.env.BASE_URL}/sub/${userResponse.data.response.id}`;
    } catch (e) {
        console.error(e);
    }

    res.send(subUrl);
};

configDotenv()
const token = process.env.BOT_TOKEN;
const app = express();

const distDir = path.resolve("apps-page/dist");
const mainPageTemplate = () => fs.readFileSync(path.join(distDir, "index.html"), "utf-8");
const redirectTemplate = () => fs.readFileSync(path.join(distDir, "redirect", "index.html"), "utf-8");
const configFile = () => fs.readFileSync('./data/app-config.json');

function safeJson(obj: any) {
    return JSON.stringify(obj)
        .replace(/</g, "\\u003c")
        .replace(/>/g, "\\u003e")
        .replace(/&/g, "\\u0026")
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");
}

app.use("/assets", express.static(path.join(distDir, "assets"), {immutable: true, maxAge: "1y"}));
app.use("/lang", express.static(path.join(distDir, "lang"), {immutable: true, maxAge: "1y"}));
app.get("/", async (req, res, next) => {
    try {
        const state: AppState = JSON.parse(configFile().toString());
        const bootstrap = `<script id="__STATE__" type="application/json">${safeJson(state)}</script>`;
        const html = mainPageTemplate().replace("<!--STATE-->", bootstrap);
        res.setHeader("Cache-Control", "private, no-store");
        res.type("html").send(html);
    } catch (e) {
        next(e);
    }
});

app.get('/redirect', async (req, res, next) => {
    const redirectUrl = req.query.url.toString();
    const html = redirectTemplate();
    res.setHeader("Cache-Control", "private, no-store");
    res.type("html").send(html);
    res.redirect(redirectUrl);
});

app.get('/auth', authMiddleware, showInitDataMiddleware);
app.get('/sub', authMiddleware, getSubMiddleware);

app.listen(parseInt(process.env.PORT) || 3000);