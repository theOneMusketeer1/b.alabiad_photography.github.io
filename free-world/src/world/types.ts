export type Biome =
  | "deep"
  | "ocean"
  | "shore"
  | "grass"
  | "forest"
  | "desert"
  | "rock"
  | "snow"

export type Tool =
  | "observe"
  | "seed"
  | "rain"
  | "warm"
  | "cool"
  | "grazer"
  | "hunter"

export type CreatureKind = "grazer" | "hunter" | "fish"

export interface Cell {
  height: number
  moisture: number
  temp: number
  fertility: number
  biome: Biome
}

export interface Creature {
  id: number
  kind: CreatureKind
  x: number
  y: number
  vx: number
  vy: number
  energy: number
  age: number
  heading: number
}

export interface WorldConfig {
  width: number
  height: number
  seed: number
}

export interface SimState {
  cells: Cell[]
  creatures: Creature[]
  time: number
  dayLength: number
  paused: boolean
  speed: number
  seed: number
  nextId: number
}
