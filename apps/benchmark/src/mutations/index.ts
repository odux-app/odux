import type { Mutation } from "../harness/harness.ts";
import { anotherPage } from "./another-page.ts";
import { anotherProject } from "./another-project.ts";
import { anotherViewer } from "./another-viewer.ts";
import { changeRecord } from "./change-record.ts";
import { identity } from "../harness/identity.ts";
import { newRows } from "./new-rows.ts";
import { rehashClasses } from "./rehash-classes.ts";
import { relabel } from "./relabel.ts";
import { remove } from "./remove.ts";
import { renumberIds } from "./renumber-ids.ts";
import { renameSection } from "./rename-section.ts";
import { shadowDom } from "./shadow.ts";
import { translate, translateLangKept } from "./translate.ts";
import { virtualize, virtualizeScrolled } from "./virtualize.ts";
import { wrap, wrapRelabel } from "./wrap.ts";

/** The mutations `pnpm bench` applies to every fixture. A new one goes in this list. */
export const mutations: readonly Mutation[] = [
  identity,
  rehashClasses,
  renumberIds,
  anotherViewer,
  anotherProject,
  anotherPage,
  relabel,
  remove,
  renameSection,
  virtualize,
  virtualizeScrolled,
  newRows,
  changeRecord,
  wrap,
  wrapRelabel,
  shadowDom,
  translate,
  translateLangKept,
];
