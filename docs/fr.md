# CuboAi

Intégrez vos babyphones **CuboAi** à Gladys Assistant : alertes pleurs, toux et température avec leur photo, état des caméras et alertes du jour, pour piloter vos scènes et vos tableaux de bord.

> Intégration non officielle : CuboAi ne publie pas d'API publique. Elle utilise le même cloud que l'application mobile CuboAi, comme l'intégration communautaire Home Assistant dont elle s'inspire.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **CuboAi** et cliquez sur **Installer**.
3. Attendez que le conteneur démarre : l'intégration apparaît dans la liste.

## Configuration

Ouvrez l'onglet **Configuration** de l'intégration :

- **E-mail** et **Mot de passe** : ceux de votre compte de l'application CuboAi. Un compte partagé (invité) fonctionne aussi.
- **Code à deux facteurs** : seulement si votre compte a la connexion à deux facteurs. Enregistrez une première fois : CuboAi vous envoie un code par SMS (ou votre application d'authentification en affiche un). Saisissez-le dans ce champ et enregistrez à nouveau **dans les 3 minutes**.
- **Intervalle de rafraîchissement** : fréquence de lecture du cloud CuboAi (60 s par défaut, 30 s minimum). Une nouvelle alerte arrive dans Gladys dans ce délai.

Le bouton **Tester la connexion** se connecte et indique le nombre de caméras trouvées. L'état en haut de l'écran explique un éventuel problème (mot de passe refusé, code attendu, cloud injoignable).

La session est gardée dans le volume privé de l'intégration : un redémarrage ne redemande pas de code.

## Appareils

Chaque caméra du compte devient un appareil **CuboAi &lt;prénom du bébé&gt;**, à ajouter depuis l'onglet **Découverte** :

| Fonctionnalité               | Contenu                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------- |
| Status (état)                | `online` (en ligne), `offline` (hors ligne) ou `unknown` (inconnu)                          |
| Last alert (dernière alerte) | type de la dernière alerte : `cry` (pleurs), `cough` (toux), `temperature`… (`other` sinon) |
| Alerts (24 h)                | nombre d'alertes sur les dernières 24 heures                                                |
| Temperature (last alert)     | température de la pièce donnée par la dernière alerte de température (°C)                   |
| Last alert photo             | photo prise par la caméra lors de la dernière alerte                                        |

## Scènes et tableaux de bord

**Déclencheurs de scène**

- **Alerte CuboAi** : un babyphone a levé une alerte. Filtrez par caméra et par type d'alerte (pleurs, toux, température, visage couvert, retournement, zone de danger, autre). La scène reçoit le type, le type CuboAi brut, la température et l'heure de l'alerte. Les alertes déjà présentes au démarrage de l'intégration ne sont jamais rejouées.
- **Babyphone en ligne ou hors ligne** : une caméra est passée hors ligne ou est revenue. Filtrez par caméra et par nouvel état.

**Actions de scène**

- **Rafraîchir CuboAi** : lit le cloud tout de suite. Renvoie le nombre de nouvelles alertes et de caméras en ligne.
- **Lire la dernière alerte CuboAi** : pour une caméra choisie, indique s'il y a eu une alerte sur 24 h, son type et il y a combien de minutes — par exemple pour n'allumer une veilleuse que si le bébé a pleuré il y a moins de 5 minutes.

Pour recevoir la photo, utilisez l'action Gladys « Envoyer une image de caméra » sur la caméra de l'appareil.

**Widget de tableau de bord**

Le widget **Babyphone CuboAi** affiche une caméra (choisie dans ses réglages, la première sinon) : sa connexion, la dernière alerte et son ancienneté, la photo de cette alerte, le nombre d'alertes du jour, la température, l'abonnement, et un bouton **Actualiser**.

## Limites

- Le cloud CuboAi ne donne qu'un accès en **lecture** : la veilleuse, les berceuses, la vidéo en direct et l'audio bidirectionnel passent par un protocole pair-à-pair propriétaire que l'intégration n'implémente pas.
- La température n'arrive qu'avec les alertes de température (quand la pièce sort de la plage réglée dans l'application) : ce n'est pas une mesure en continu.
- Les alertes pleurs et toux dépendent de l'abonnement CuboAi de la caméra.

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-cuboai/issues).
