'use client';

import { createContext, useContext } from 'react';
import { DEFAULT_SCORING, type ScoringConfig } from '@/lib/scoringConfig';

// Los puntos de la pandilla, para que cualquier texto de la app diga lo que vale cada cosa de verdad
export const ScoringCtx = createContext<ScoringConfig>(DEFAULT_SCORING);
export const useScoring = () => useContext(ScoringCtx);
