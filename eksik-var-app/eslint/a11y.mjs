// Yerel ESLint kuralı: yalnız simgeden oluşan dokunulabilir öğe ekran okuyucuda ad taşımalı.
// <TouchableOpacity><Ionicons …/></TouchableOpacity> gibi (çocukları yalnız simge olan) düğmede
// accessibilityLabel yoksa uyarır. Çözüm: components.js'teki IconButton (label zorunlu).
const DOKUNMA = new Set(["TouchableOpacity", "Pressable", "TouchableHighlight", "TouchableWithoutFeedback"]);
const SIMGE = new Set(["Ionicons", "MaterialIcons", "MaterialCommunityIcons", "Feather", "FontAwesome", "AntDesign"]);
const ad = (n) => (n && n.type === "JSXIdentifier" ? n.name : n && n.type === "JSXMemberExpression" ? ad(n.property) : null);
const anlamli = (c) => !(c.type === "JSXText" && !c.value.trim()) && !(c.type === "JSXExpressionContainer" && c.expression.type === "JSXEmptyExpression");

export default {
  rules: {
    "icon-button-label": {
      meta: { type: "problem", docs: { description: "Simge düğmesinde accessibilityLabel zorunlu (IconButton kullan)" }, schema: [] },
      create(ctx) {
        return {
          JSXElement(node) {
            const o = node.openingElement;
            if (!DOKUNMA.has(ad(o.name))) return;
            const attrs = o.attributes;
            if (attrs.some((a) => a.type === "JSXSpreadAttribute")) return;
            if (attrs.some((a) => a.name && ["accessibilityLabel", "aria-label", "accessible"].includes(a.name.name))) return;
            const cocuk = node.children.filter(anlamli);
            if (cocuk.length !== 1 || cocuk[0].type !== "JSXElement") return;
            if (!SIMGE.has(ad(cocuk[0].openingElement.name))) return;
            ctx.report({ node: o, message: "Yalnız simgeli düğmenin ekran okuyucu adı yok: IconButton (label) kullan ya da accessibilityLabel ver." });
          },
        };
      },
    },
  },
};
