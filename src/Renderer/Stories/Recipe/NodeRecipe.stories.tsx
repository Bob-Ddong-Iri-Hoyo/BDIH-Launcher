import type { Meta, StoryObj } from "@storybook/react";
import { NodeRecipe } from "./NodeRecipe";

const meta = {
  title: "Experimental/Node Recipe",
  component: NodeRecipe,
  parameters: { layout: "fullscreen", controls: { disable: true } },
} satisfies Meta<typeof NodeRecipe>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ScriptNode: Story = { name: "TS 노드 · Steam 설치 정보와 패키지", args: { demo: "script" } };
export const CreateBottle: Story = { name: "Bottle 생성 · 사용자 입력", args: { demo: "bottle" } };
export const Debug: Story = { name: "디버그 · HoYoPlay 분기", args: { demo: "hoyo", debug: true } };
export const BlankBottle: Story = { name: "빈 Bottle 생성 레시피", args: { demo: "bottle", blank: true } };
export const RegisterApp: Story = { name: "앱 등록 · 메타데이터로 조건부 실행", args: { demo: "register" } };
export const Discovery: Story = { name: "탐색 요청 · 원신 등록과 실행", args: { demo: "discovery" } };

export const Steam: Story = { name: "Steam 실행 레시피", args: { sample: "steam" } };
export const EternalReturn: Story = { name: "Steam · 이터널 리턴", args: { sample: "eternalReturn" } };
export const HoYoPlay: Story = { name: "HoYoPlay · 실행 결과 분기", args: { demo: "hoyo" } };
export const Genshin: Story = { name: "원신", args: { sample: "genshin" } };
export const StarRail: Story = { name: "붕괴: 스타레일", args: { sample: "hsr" } };
export const Zenless: Story = { name: "젠레스 존 제로", args: { sample: "zzz" } };
export const CustomWine: Story = { name: "커스텀 Wine · D3DMetal", args: { demo: "wine" } };
export const ControlFlow: Story = { name: "If · And · Or · For", args: { demo: "logic" } };
export const Blank: Story = { name: "빈 레시피", args: { blank: true } };
export const GraphicsStack: Story = { name: "그래픽 템플릿 · DXVK + MoltenVK", args: { demo: "graphics" } };
