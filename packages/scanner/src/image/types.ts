// Types only, so the report code (and the web app) can name them without loading the image reader.
import type { Distro } from "./os-packages.ts";

export interface ImageLayer { index: number; digest?: string; createdBy?: string; size: number }
export interface ImageInfo {
  /** The archive's file name. */
  file: string;
  tags: string[];
  os?: string;
  architecture?: string;
  distro?: Distro;
  layers: ImageLayer[];
  /** Regular files in the final filesystem. */
  files: number;
  /** Files the image adds that went through the code, config, certificate, key and secret detectors. */
  scanned: number;
  /** Files installed by an OS package and unchanged: not scanned for code or config findings. */
  packageFiles: number;
  /** Files in the CA bundle, runtime and library trees: read for versions only. */
  libraryFiles: number;
  packages: { manager: "dpkg" | "apk"; count: number }[];
}
