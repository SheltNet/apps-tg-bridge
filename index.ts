import {type InitData, parse, validate} from '@telegram-apps/init-data-node';
import express, {type ErrorRequestHandler, type RequestHandler, type Response,} from 'express';
import {configDotenv} from "dotenv";
import axios from "axios";
import cors from "cors";
import { retrieveRawInitData } from "@telegram-apps/sdk";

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

const defaultErrorMiddleware: ErrorRequestHandler = (err, _req, res) => {
    res.status(500).json({
        error: err.message,
    });
};

configDotenv()
const token = process.env.BOT_TOKEN;
const app = express();

app.use(cors({
    origin: `${process.env.APPS_URL}`,
    allowedHeaders: ['*'],
    methods: ['GET', 'OPTIONS'],
}))
app.use(authMiddleware);
app.get('/', showInitDataMiddleware);
app.get('/sub', getSubMiddleware);
app.use(defaultErrorMiddleware);

app.listen(parseInt(process.env.PORT || "3000"));


async function loadTelegramUser() {
    const initDataRaw = retrieveRawInitData();
    console.log('initDataRaw', initDataRaw)

    try {
        // const userResponse = await axios.get(
        //     import.meta.env.VITE_BRIDGE_URL,
        //     {headers: {"Authorization": `tma ${initDataRaw}`}}
        // );
        // console.log('userResponse', userResponse);
        //
        // const subResponse = await axios.get(
        //     `${import.meta.env.VITE_BRIDGE_URL}/sub`,
        //     {headers: {"Authorization": `tma ${initDataRaw}`}}
        // );
        // console.log(subResponse);

        // state.panel = {subscriptionUrl: subResponse.data};

        // const data = userResponse.data;
        // const user = data.user;
        // setTelegramUser(user);
    } catch (e) {
        console.error(e);
    }
}