import express, {type RequestHandler, type Response,} from 'express';
import {configDotenv} from "dotenv";
import axios from "axios";
import * as path from "node:path";
import * as fs from "node:fs";
import {type InitData, parse, validate} from "@tma.js/init-data-node";
import {ApiResponse, AppState, UserDto, UserInfo} from "./models";

configDotenv();

const apiUrl = process.env.API_URL;
const subUrl = process.env.SUB_URL;
const apiKey = process.env.API_KEY;
const port = Number(process.env.PORT) || 3000;
const botToken = process.env.BOT_TOKEN;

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
                validate(authData, botToken, {expiresIn: 3600});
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

const getInfoMiddleware: RequestHandler = async (req, res, next) => {
    let userInfo: UserInfo = null;
    try {
        const userResponse = await axios.get<ApiResponse<UserDto>>(`${apiUrl}/users/tgId/${getInitData(res).user.id}`,
            {headers: {'X-API-KEY': apiKey}})
        console.log(userResponse);

        const userDto = userResponse.data.response;
        userInfo = {
            user: userDto,
            sub: userDto ? `${subUrl}/${userDto.id}` : null,
        }
    } catch (e) {
        console.error(e);
    }

    res.send(userInfo);
};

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

app.use("/assets", express.static(path.join(distDir, "assets")));
app.use("/lang", express.static(path.join(distDir, "lang")));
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
    const html = redirectTemplate();
    res.setHeader("Cache-Control", "private, no-store");
    res.type("html").send(html);
});

app.get('/auth', authMiddleware, showInitDataMiddleware);
app.get('/info', authMiddleware, getInfoMiddleware);

console.log(`Listening on port ${port}`);
app.listen(port);