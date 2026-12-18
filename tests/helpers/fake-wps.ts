import type {
  WpsApplication,
  WpsPluginStorage,
  WpsPresentation,
  WpsShape,
  WpsShapes,
  WpsSlide,
  WpsTags,
  WpsTaskPane,
} from '../../src/wps/types';

export class FakeTags implements WpsTags {
  private readonly values = new Map<string, string>();

  get Count(): number {
    return this.values.size;
  }

  Add(name: string, value: string): void {
    if (this.values.has(name)) throw new Error(`tag already exists: ${name}`);
    this.values.set(name, String(value));
  }

  Item(name: string): string {
    return this.values.get(name) ?? '';
  }

  Delete(name: string): void {
    this.values.delete(name);
  }
}

export class FakeShape implements WpsShape {
  Id: number;
  Name = '';
  Type: number;
  AutoShapeType?: number;
  Left: number;
  Top: number;
  Width: number;
  Height: number;
  Rotation = 0;
  HorizontalFlip = false;
  VerticalFlip = false;
  Tags = new FakeTags();
  Line = { Visible: -1, ForeColor: { RGB: 0 }, Weight: 0.75 };
  Fill = { Visible: -1 };

  private readonly slide: FakeSlide;

  constructor(
    slide: FakeSlide,
    id: number,
    type: number,
    autoShapeType: number | undefined,
    left: number,
    top: number,
    width: number,
    height: number,
  ) {
    this.slide = slide;
    this.Id = id;
    this.Type = type;
    this.AutoShapeType = autoShapeType;
    this.Left = left;
    this.Top = top;
    this.Width = width;
    this.Height = height;
  }

  Delete(): void {
    this.slide.removeShape(this);
  }

  Flip(cmd: number): void {
    if (cmd === 0) this.HorizontalFlip = !this.HorizontalFlip;
    else if (cmd === 1) this.VerticalFlip = !this.VerticalFlip;
    else throw new Error(`unknown flip command ${cmd}`);
  }
}

export class FakeShapes implements WpsShapes {
  readonly items: FakeShape[] = [];
  private nextId = 1;
  private readonly slide: FakeSlide;

  constructor(slide: FakeSlide) {
    this.slide = slide;
  }

  get Count(): number {
    return this.items.length;
  }

  Item(index: number): FakeShape {
    const shape = this.items[index - 1];
    if (!shape) throw new Error(`shape index out of range: ${index}`);
    return shape;
  }

  AddShape(type: number, left: number, top: number, width: number, height: number): FakeShape {
    const shape = new FakeShape(this.slide, this.nextId++, 1, type, left, top, width, height);
    this.items.push(shape);
    return shape;
  }

  AddLine(beginX: number, beginY: number, endX: number, endY: number): FakeShape {
    const shape = new FakeShape(
      this.slide,
      this.nextId++,
      9,
      undefined,
      Math.min(beginX, endX),
      Math.min(beginY, endY),
      Math.max(Math.abs(endX - beginX), 0.05),
      Math.max(Math.abs(endY - beginY), 0.05),
    );
    shape.HorizontalFlip = endX < beginX;
    shape.VerticalFlip = endY < beginY;
    this.items.push(shape);
    return shape;
  }
}

export class FakeSlide implements WpsSlide {
  SlideID: number;
  SlideIndex?: number;
  Name?: string;
  Shapes: FakeShapes;

  constructor(slideId: number, slideIndex: number) {
    this.SlideID = slideId;
    this.SlideIndex = slideIndex;
    this.Name = `Slide ${slideIndex}`;
    this.Shapes = new FakeShapes(this);
  }

  removeShape(shape: FakeShape): void {
    const index = this.Shapes.items.indexOf(shape);
    if (index >= 0) this.Shapes.items.splice(index, 1);
  }
}

export class FakePresentation implements WpsPresentation {
  Name = '演示文稿1';
  FullName = 'C:\\test\\presentation.pptx';
  PageSetup = { SlideWidth: 960, SlideHeight: 540 };
  readonly slideList: FakeSlide[] = [];

  get Slides(): { Count: number; Item(index: number): FakeSlide } {
    const slideList = this.slideList;
    return {
      get Count() {
        return slideList.length;
      },
      Item(index: number) {
        const slide = slideList[index - 1];
        if (!slide) throw new Error(`slide index out of range: ${index}`);
        return slide;
      },
    };
  }

  addSlide(): FakeSlide {
    const slide = new FakeSlide(256 + this.slideList.length, this.slideList.length + 1);
    this.slideList.push(slide);
    return slide;
  }
}

export interface FakeWpsEnvironment {
  app: WpsApplication;
  presentation: FakePresentation;
  slide: FakeSlide;
}

export function createFakeWps(): FakeWpsEnvironment {
  const presentation = new FakePresentation();
  const slide = presentation.addSlide();
  let taskPane: WpsTaskPane | null = null;
  const storage = new Map<string, string>();
  const pluginStorage: WpsPluginStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => {
      storage.set(key, value);
    },
  };
  const app: WpsApplication = {
    ActivePresentation: presentation,
    ActiveWindow: { View: { Slide: slide } },
    PluginStorage: pluginStorage,
    CreateTaskPane: () => {
      taskPane = { ID: '1', Visible: false, DockPosition: 2 };
      return taskPane;
    },
    GetTaskPane: () => {
      if (!taskPane) throw new Error('no task pane');
      return taskPane;
    },
    Enum: { msoCTPDockPositionRight: 2 },
  };
  return { app, presentation, slide };
}
