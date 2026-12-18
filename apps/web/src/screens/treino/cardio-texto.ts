// Nome e linha de uma sessão de cardio, para o Cardio e o Histórico (#430: o Histórico não baixa a tela do Cardio junto).
import * as C from "@ciclo/core";
import { fmt } from "../../lib/util.ts";

export const cardioName = (id: string) => C.CARDIO_BY_ID[id]?.nm ?? id;
/** "30 min · 4,2 km · Zona 2" */
export const cardioLine = (e: C.CardioEntry) => `${e.minutes} min${e.distanceKm ? ` · ${fmt(e.distanceKm, 1)} km` : ""} · ${C.INTENSITIES[e.intensity]?.nm ?? e.intensity}`;
