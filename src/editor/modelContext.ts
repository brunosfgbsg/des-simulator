import { createContext, useContext } from 'react';
import type { Model } from '../model/types';
import { emptyModel } from '../model/factory';

/** Modelo atual, para os campos que precisam de listar nomes (ajudante de expressões, menus). */
export const ModelContext = createContext<Model>(emptyModel());
export const useModel = () => useContext(ModelContext);
