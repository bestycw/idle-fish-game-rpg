function r(o,t){return o.inventory.some(n=>n.id===t)?{...o,inventory:o.inventory.map(n=>n.id===t?{...n,favorite:!n.favorite}:n)}:o}export{r as t};
