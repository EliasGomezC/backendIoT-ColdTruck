const express = require("express");
const Sensor_Box = require("../models/Sensor_Box");
const Sensor = require('../models/Sensor')
const Box = require('../models/Box')
const Trip = require('../models/Trip')

const router = express.Router();
router.get("/", async (_req, res) => {
    try {
        const sensor_box = await Sensor_Box.find().populate([{ path: "IDSensor" }, { path: "IDBox" }]);
        res.json(sensor_box);
    } catch (error) {
        console.error("GET /sensors_boxs", error);
        res.status(500).json({ error: "Error getting boxs" });
    }
});

router.get("/box/:id", async (req, res) => {
    try {
        const { id } = req.params;

        const sensorBoxes = await Sensor_Box.find({ IDBox: parseInt(id) })
            .populate([{ path: "IDSensor" }, { path: "IDBox" }]);

        if (sensorBoxes.length === 0) {
            return res.status(404).json({ message: "No assignments found for this box ID." });
        }

        res.json(sensorBoxes);
    } catch (error) {
        console.error(`GET /sensor_box/box/${req.params.id}`, error);
        res.status(500).json({ error: "Error fetching assignments for this box." });
    }
});

router.get("/sensor/:id", async (req, res) => {
    try {
        const { id } = req.params;

        // Validación básica
        if (!id || typeof id !== "string") {
            return res.status(400).json({ error: "Invalid sensor ID format." });
        }

        console.log(`[GET] Buscando asignaciones para IDSensor: ${id}`);

        // Consulta a la colección sensor_box filtrando por IDSensor
        const sensorBoxes = await Sensor_Box.find({ IDSensor: id })
            .populate([
                { path: "IDSensor", strictPopulate: false },
                { path: "IDBox", strictPopulate: false }
            ]);

        if (!sensorBoxes || sensorBoxes.length === 0) {
            return res.status(404).json({ message: "No se encontraron asignaciones para este ID de sensor." });
        }

        res.status(200).json(sensorBoxes);
    } catch (error) {
        console.error(`[ERROR] GET /sensor_box/sensor/${req.params.id}`, error);
        res.status(500).json({ error: "Error al obtener asignaciones para este sensor." });
    }
});


// GET /sensor_box/sensor/:id/active-box
router.get("/sensor/:id/active-box", async (req, res) => {
    try {
        const { id } = req.params;

        if (!id || typeof id !== "string") {
            return res.status(400).json({ error: "Formato de IDSensor inválido." });
        }

        // Buscar asignación activa del sensor
        const activeAssignment = await Sensor_Box.findOne({
            IDSensor: id,
            dateEnd: null
        });

        if (!activeAssignment) {
            return res.status(404).json({ message: "El sensor no tiene una caja asignada actualmente." });
        }

        return res.status(200).json({ IDBox: activeAssignment.IDBox });

    } catch (error) {
        console.error("Error al obtener IDBox asignado:", error);
        return res.status(500).json({ error: "Error interno al buscar asignación del sensor." });
    }
});


router.post('/', async (req, res) => {
    try {
        const sensor_box = new Sensor_Box({
            IDSensor: req.body.IDSensor,
            IDBox: req.body.IDBox,
            dateStart: req.body.dateStart,
        });
        await sensor_box.save();
        res.status(201).json(sensor_box);
        console.log("Intentando guardar:", {
            IDSensor: req.body.IDSensor,
            IDBox: req.body.IDBox,
            dateStart: req.body.dateStart
        });
    } catch (error) {
        console.error("❌ Error saving sensor_box:", JSON.stringify(error, null, 2));
        res.status(400).json({ error: 'Error saving sensor_box' });
    }

});

router.get("/available-sensors", async (_req, res) => {
    try {
        const sensors = await Sensor.aggregate([
            { $match: { status: "Active" } },
            {
                $lookup: {
                    from: "sensor_box",
                    localField: "_id",
                    foreignField: "IDSensor",
                    as: "assignments"
                }
            },
            {
                $match: {
                    assignments: {
                        $not: {
                            $elemMatch: { dateEnd: null }
                        }
                    }
                }
            },
            { $sort: { createdAt: -1 } },
            {
                $project: {
                    _id: 1,
                    type: 1,
                    status: 1,
                    createdAt: 1,
                    updatedAt: 1
                }
            }
        ]);

        res.json(sensors);
    } catch (error) {
        console.error("GET /available-sensors", error);
        res.status(500).json({ error: "Error getting available sensors" });
    }
});


router.put("/deassign/:boxId", async (req, res) => {
    try {
        const closed = await Sensor_Box.findOneAndUpdate(
            { IDBox: parseInt(req.params.boxId), dateEnd: null },
            { dateEnd: new Date() },
            { new: true }
        );

        if (!closed) {
            return res.status(404).json({ error: "No active assignment found for this box." });
        }

        res.json(closed);
    } catch (error) {
        console.error("Error during deassignment:", error);
        res.status(500).json({ error: "Failed to deassign sensor." });
    }
});



router.put("/change-sensor/:boxId", async (req, res) => {
    try {
        const { boxId } = req.params;
        const { newSensorId } = req.body;

        const boxIdNum = parseInt(boxId);
        if (!newSensorId || typeof newSensorId !== "string") {
            return res.status(400).json({ error: "newSensorId is required" });
        }

        // LOG: Buscar relación activa
        const activeAssignment = await Sensor_Box.findOne({ IDBox: boxIdNum, dateEnd: null });
        console.log("🟡 Relación activa encontrada:", activeAssignment);

        // Intentar cerrar
        const closed = await Sensor_Box.findOneAndUpdate(
            { IDBox: boxIdNum, dateEnd: null },
            { dateEnd: new Date() },
            { new: true }
        );

        if (!closed) {
            console.log("⚠️ No se encontró relación activa para cerrar.");
        } else {
            console.log("✅ Relación cerrada:", closed);
        }

        // Crear nueva relación
        const newAssignment = await Sensor_Box.create({
            IDBox: boxIdNum,
            IDSensor: newSensorId,
            dateStart: new Date(),
            dateEnd: null
        });

        res.status(201).json(newAssignment);
    } catch (error) {
        console.error("❌ Error changing sensor:", error);
        res.status(500).json({ error: "Failed to change sensor" });
    }
});


router.get('/trip/:idBox', async (req, res) => {
  const { idBox } = req.params; // Obtenemos el IDBox desde los parámetros de la URL

  try {
    // Buscar el Box con el IDBox y status "On Trip"
    const box = await Box.findOne({ _id: parseInt(idBox), status: "On Trip" });

    if (!box) {
      return res.status(404).json({ message: 'No se encontró el box con status "On Trip"' });
    }

    // Obtener la fecha actual
    const fechaActual = new Date();

    // Buscar el viaje "In Transit" más cercano en el futuro o en el pasado
    const trips = await Trip.find({
      IDBox: parseInt(idBox),  // Asegurarse de que el viaje es para este box
      status: "In Transit",  // Filtramos los viajes que están en estado "In Transit"
      $or: [
        { scheduledDepartureDate: { $gte: fechaActual } },  // Filtramos viajes con fecha de salida futura o igual
        { scheduledDepartureDate: { $lte: fechaActual } }   // Filtramos viajes con fecha de salida pasada o igual
      ]
    }).sort({ scheduledDepartureDate: 1 })  // Ordenamos por fecha de salida ascendente (más cercana)
      .limit(2);  // Nos interesa al menos un viaje hacia el futuro o el pasado

    if (trips.length === 0) {
      return res.status(404).json({ message: 'No hay viajes en estado "In Transit" con fechas cercanas a la fecha actual' });
    }

    // Comparamos los viajes que encontramos para encontrar el más cercano a la fecha actual
    let closestTrip = trips[0];  // Inicializamos con el primer viaje encontrado

    // Si el primer viaje está en el futuro, intentamos comparar el pasado también
    if (trips.length > 1) {
      const tripFuture = trips[0];
      const tripPast = trips[1];

      // Comparar cuál de los dos viajes está más cerca de la fecha actual
      const diffFuture = Math.abs(new Date(tripFuture.scheduledDepartureDate) - fechaActual);
      const diffPast = Math.abs(new Date(tripPast.scheduledDepartureDate) - fechaActual);

      closestTrip = diffFuture < diffPast ? tripFuture : tripPast;
    }

    // Devolver el IDTrip del viaje más cercano
    return res.status(200).json({ IDTrip: closestTrip._id });
  } catch (error) {
    console.error('Error al realizar la consulta:', error);
    return res.status(500).json({ message: 'Error interno del servidor' });
  }
});





module.exports = router;
